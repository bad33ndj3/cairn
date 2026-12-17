// Made by scripts/build.mjs from src/skill/. Do not change this file.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import "node:fs/promises";
import "node:os";
import "node:path";
// src/main/glab.ts
/** The only file that knows glab. The rest of cairn calls one function: a request goes in, an answer comes out. */
/** Splits what `glab api --include` prints. Undefined when there is no status line. */
function readAnswer(out) {
	if (!/^HTTP\/[\d.]+ \d{3}/.test(out.subarray(0, 20).toString("latin1"))) return;
	const [a, b] = [out.indexOf("\r\n\r\n"), out.indexOf("\n\n")];
	const [end, skip] = a >= 0 && (b < 0 || a < b) ? [a, 4] : [b < 0 ? out.length : b, 2];
	const [first, ...lines] = out.subarray(0, end).toString("utf8").split(/\r?\n/);
	const headers = new Map(lines.map((line) => {
		const at = line.indexOf(":");
		return [line.slice(0, at).toLowerCase(), line.slice(at + 1).trim()];
	}));
	return {
		status: Number(first.split(" ")[1]),
		headers,
		body: out.subarray(end + skip)
	};
}
// src/shared/files.ts
/** Reads a changed file from the list of GitLab. */
function toFile(d) {
	const diff = typeof d.diff === "string" ? d.diff : "";
	const tooLarge = d.too_large === true;
	return {
		oldPath: String(d.old_path),
		newPath: String(d.new_path),
		kind: d.new_file ? "new" : d.deleted_file ? "deleted" : d.renamed_file ? "renamed" : "changed",
		tooLarge,
		noLines: tooLarge || !diff && d.renamed_file === true && d.collapsed !== true,
		diff,
		...d.a_mode && d.b_mode && d.a_mode !== d.b_mode && ![d.a_mode, d.b_mode].includes("0") && { modes: [String(d.a_mode), String(d.b_mode)] },
		...d.generated_file === true && { generated: true }
	};
}
// src/shared/link.ts
var part = /^[\p{L}\p{N}_][\p{L}\p{N}_.-]*$/u;
/** Reads a link to a merge request, or to a part of it. */
function parseLink(text) {
	let url;
	try {
		url = new URL(text.trim());
	} catch {
		return;
	}
	if (!/^https?:$/.test(url.protocol) || url.username || url.password) return;
	let path;
	try {
		path = decodeURIComponent(url.pathname);
	} catch {
		return;
	}
	const match = /^\/(.+?)(?:\/-)?\/merge_requests\/([1-9]\d{0,9})(?:\/.*)?$/.exec(path);
	if (!match) return;
	const parts = match[1].split("/");
	if (parts.length < 2 || !parts.every((p) => part.test(p))) return;
	const note = /^#note_(\d{1,15})$/.exec(url.hash);
	return {
		host: url.host,
		project: match[1],
		iid: Number(match[2]),
		...note && { note: Number(note[1]) }
	};
}
var linkOf = (ref) => `https://${ref.host}/${ref.project}/-/merge_requests/${ref.iid}`;
// src/shared/order.ts
var pathOf = (file) => file.kind === "deleted" ? file.oldPath : file.newPath;
var steps = [
	/^proposal\.md$/,
	/^specs\//,
	/^design\.md$/,
	/^tasks\.md$/
];
/** Where a file stands: its group, the change it belongs to, and its step in that change. */
function rank(file) {
	const path = pathOf(file);
	const at = `/${path}`.indexOf("/openspec/");
	if (at < 0) return [
		2,
		"",
		0,
		path
	];
	const [kind, ...rest] = path.slice(at + 9).split("/");
	if (kind === "specs") return [
		0,
		"",
		0,
		path
	];
	if (kind !== "changes" || rest.length < 2) return [
		2,
		"",
		0,
		path
	];
	const archived = rest[0] === "archive";
	if (archived && file.kind === "renamed" && !file.diff && !file.tooLarge && file.noLines) return [
		3,
		"",
		0,
		path
	];
	const inside = rest.slice(archived ? 2 : 1).join("/");
	const step = steps.findIndex((s) => s.test(inside));
	return [
		1,
		path.slice(0, path.length - inside.length),
		step < 0 ? steps.length : step,
		path
	];
}
var compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
var isOpenSpec = (file) => rank(file)[0] < 2;
/** OpenSpec first (current specs, then each change: proposal, specs, design, tasks), then the rest by path. */
function orderFiles(files) {
	const ranks = new Map(files.map((file) => [file, rank(file)]));
	return [...files].sort((a, b) => {
		const [x, y] = [ranks.get(a), ranks.get(b)];
		for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return compare(x[i], y[i]);
		return 0;
	});
}
// src/shared/reading-order.ts
/**
* The reading order that the author, or the agent of the author, wrote in the description.
* Everyone who can edit the description can write it. So every line is read once, with patterns that cannot become slow.
*/
var levels = [
	"high",
	"medium",
	"low",
	"skip"
];
var most = {
	reasons: 20,
	ranges: 20,
	text: 1e3
};
var startLine = (head) => `<!-- cairn:v1 head=${head} -->`;
var endLine = "<!-- /cairn -->";
function readStart(line) {
	if (!line.startsWith("<!-- cairn:v", line.search(/[^ ]|$/)) || /^ {4}/.test(line)) return;
	const text = line.trim();
	const version = /^<!-- cairn:v(\d{1,6})(?= |-->)/.exec(text);
	if (!version || !text.endsWith("-->")) return;
	const head = text.slice(0, 300).split(" ").find((part) => part.startsWith("head="))?.slice(5).toLowerCase();
	return {
		version: Number(version[1]),
		head: head && /^[0-9a-f]{7,64}$/.test(head) ? head : void 0
	};
}
var isEnd = (line) => line.trim() === endLine;
/** Finds every block. An example between code fences is not a block. `from` and `to` are places in the text. */
function findBlocks(description) {
	const lines = description.split("\n");
	const at = [0];
	for (const line of lines) at.push(at[at.length - 1] + line.length + 1);
	const place = (line) => Math.min(at[line], description.length);
	const scan = (lastFence) => {
		const blocks = [];
		let fence;
		for (let i = 0; i < lines.length; i++) {
			const line = lines[i];
			const sign = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
			if (fence) {
				if (sign?.startsWith(fence.sign) && line.trim() === sign) fence = void 0;
				continue;
			}
			if (sign && i < lastFence && !(sign[0] === "`" && line.trim().slice(sign.length).includes("`"))) {
				fence = {
					sign,
					line: i
				};
				continue;
			}
			const start = readStart(line);
			if (!start) continue;
			let end = i + 1;
			while (end < lines.length && !isEnd(lines[end]) && !readStart(lines[end])) end++;
			const finished = end < lines.length && isEnd(lines[end]);
			blocks.push({
				...start,
				finished,
				lines: finished ? lines.slice(i + 1, end) : [],
				from: place(i),
				to: place(finished ? end + 1 : i + 1)
			});
			if (finished) i = end;
		}
		return fence ? fence.line : blocks;
	};
	const first = scan(1e400);
	return typeof first === "number" ? scan(first) : first;
}
/** Undefined when the text after the last colon is not about lines. An empty list means: lines that cannot exist. */
function readLines(tail) {
	if (!/^[\d,-]+$/.test(tail)) return;
	const parts = tail.split(",");
	if (parts.length > most.ranges) return [];
	const ranges = parts.map((part) => /^(\d{1,7})(?:-(\d{1,7}))?$/.exec(part)).map((m) => m && {
		start: Number(m[1]),
		end: Number(m[2] ?? m[1])
	});
	return ranges.every((r) => r && r.start > 0 && r.end >= r.start) ? ranges : [];
}
function readStep(line) {
	const match = /^ {0,3}\d{1,9}[.)][ \t]+\*\*([^*]+)\*\*[ \t]+`([^`]+)`(.*)$/.exec(line);
	if (!match) return { why: "format" };
	const [, word, name, rest] = match;
	const level = word.trim().toLowerCase();
	const path = name.slice(0, 300);
	if (!levels.includes(level)) return {
		why: "level",
		path,
		level: word.trim().slice(0, 40)
	};
	const text = /^[ \t]*:(.*)$/.exec(rest)?.[1].trim();
	if (!text) return {
		why: "reason",
		path
	};
	return {
		level,
		name,
		text: text.length > most.text ? `${text.slice(0, most.text)}…` : text
	};
}
/** Puts the files in the order of the description, or in our own order when there is none. */
function readingOrder(description, files) {
	const [block, ...more] = findBlocks(description);
	const own = (warnings, skipped = []) => ({
		from: "cairn",
		files: orderFiles(files).map((file, i) => ({
			file,
			number: i + 1,
			reasons: []
		})),
		skipped,
		warnings
	});
	if (!block) return own([]);
	const warnings = more.length ? ["two-blocks"] : [];
	if (block.version !== 1) return own(["version", ...warnings]);
	if (!block.finished) return own(["unfinished", ...warnings]);
	const byNew = new Map(files.map((f) => [f.newPath, f]));
	const byOld = new Map(files.map((f) => [f.oldPath, f]));
	const find = (path) => byNew.get(path) ?? byOld.get(path);
	const listed = /* @__PURE__ */ new Map();
	const skipped = [];
	let number = 0;
	for (const raw of block.lines) {
		const line = raw.trimEnd();
		if (!line || /^ {0,3}#{1,6} /.test(line)) continue;
		number++;
		const step = readStep(line);
		if ("why" in step) {
			skipped.push({
				step: number,
				...step
			});
			continue;
		}
		const colon = step.name.lastIndexOf(":");
		const lines = colon > 0 ? readLines(step.name.slice(colon + 1)) : void 0;
		let file = find(lines ? step.name.slice(0, colon) : step.name);
		const whole = !file && lines ? find(step.name) : void 0;
		file ??= whole;
		if (!file) {
			skipped.push({
				step: number,
				why: "not-changed",
				path: (lines ? step.name.slice(0, colon) : step.name).slice(0, 300)
			});
			continue;
		}
		const reason = {
			level: step.level,
			text: step.text,
			lines: whole ? [] : lines ?? []
		};
		const known = listed.get(file);
		if (!known) listed.set(file, {
			file,
			level: step.level,
			reasons: [reason]
		});
		else if (known.reasons.length >= most.reasons) skipped.push({
			step: number,
			why: "too-many",
			path: pathOf(file)
		});
		else {
			known.reasons.push(reason);
			if (levels.indexOf(step.level) < levels.indexOf(known.level)) known.level = step.level;
		}
	}
	if (!listed.size) return own(["empty", ...warnings], skipped);
	if (!block.head) warnings.push("no-commit");
	const rest = orderFiles(files.filter((f) => !listed.has(f))).map((file) => ({
		file,
		reasons: []
	}));
	return {
		from: "description",
		files: [...listed.values(), ...rest].map((f, i) => ({
			...f,
			number: i + 1
		})),
		skipped,
		warnings,
		head: block.head
	};
}
var sameCommit = (a, b) => a.length >= 7 && b.length >= 7 && (a.startsWith(b) || b.startsWith(a));
// src/skill/check.ts
/** The rules for an order that helps a reviewer. The format itself is in `shared/reading-order.ts`, the same file that cairn uses. */
var longest = 300;
/** The block of an order file, without anything before or after it. */
function blockOf(text) {
	const [block, ...more] = findBlocks(text);
	return block?.finished && !more.length ? text.slice(block.from, block.to).trim() : void 0;
}
var whySkipped = ({ step, why, path, level }) => `Step ${step}: ${{
	format: "not in the form: 1. **level** `path:lines`: reason",
	level: `"${level}" is not a level. Use high, medium, low or skip.`,
	reason: `there is no reason after \`${path}\`.`,
	"not-changed": `\`${path}\` is not changed in this merge request. Copy the path from \`show\`.`,
	"too-many": `too many steps for \`${path}\`.`
}[why]}`;
/**
* Says what is wrong with an order. An empty list means that cairn reads every step.
* `lineCount` gives the number of lines in the new version of a file.
*/
function problemsOf(text, files, head, lineCount) {
	const block = blockOf(text);
	if (!block) return [`The file must have one block: the first line that \`show\` gave, the steps, and then ${endLine}`];
	const order = readingOrder(block, files);
	const problems = order.skipped.map(whySkipped);
	if (order.warnings.includes("version")) problems.push("The first line must start with <!-- cairn:v1");
	if (order.warnings.includes("empty")) problems.push("There is no step.");
	if (order.from === "description") {
		if (!order.head) problems.push("The first line does not name a commit. Copy that line from `show`.");
		else if (!sameCommit(order.head, head)) problems.push(`The order is for commit ${order.head.slice(0, 8)}, but the latest is ${head.slice(0, 8)}. Read what changed, update the steps, and then take the new first line from \`show\`.`);
	}
	const listed = order.files.filter((f) => f.reasons.length);
	for (const { file, reasons } of order.files) {
		const path = pathOf(file);
		if (path.includes("`")) continue;
		if (!reasons.length) problems.push(`\`${path}\` has no step.`);
		if (reasons.length > 1) problems.push(`\`${path}\` has ${reasons.length} steps. Make it one. It can name more lines: \`path:12,32-38\`.`);
		for (const reason of reasons) {
			const prose = reason.text.replace(/`[^`]*`/g, "");
			if (reason.text.length > longest) problems.push(`\`${path}\`: the reason has ${reason.text.length} characters. Use at most ${longest}.`);
			if (/(^|[^\w/])@\w/.test(prose)) problems.push(`\`${path}\`: GitLab sends a message to everyone after an @. Write it between backticks, or leave it out.`);
			if (file.kind === "deleted" && reason.lines.length) problems.push(`\`${path}\` is deleted, so it has no new lines. Leave the lines out.`);
			else if (reason.lines.some((l) => l.end > lineCount(path))) problems.push(`\`${path}\` has ${lineCount(path)} lines in the new version. The step names a line after that.`);
		}
	}
	const toRead = listed.filter((f) => f.level !== "skip");
	const high = toRead.filter((f) => f.level === "high").length;
	if (toRead.length > 3 && high * 2 > toRead.length) problems.push(`${high} of ${toRead.length} files have level high. Then the level does not help. Choose: at most half.`);
	const code = toRead.findIndex((f) => !isOpenSpec(f.file));
	const late = code < 0 ? void 0 : toRead.slice(code).find((f) => isOpenSpec(f.file) && /\/proposal\.md$|\/specs\//.test(pathOf(f.file)));
	if (late) problems.push(`\`${pathOf(late.file)}\` says what should happen. Put it before \`${pathOf(toRead[code].file)}\`.`);
	return problems;
}
/** Puts the block in the description. All other text stays exactly the same. */
function putBlock(description, block) {
	const [old, ...more] = findBlocks(description);
	if (!old) return description.trim() ? `${description}${description.endsWith("\n") ? "\n" : "\n\n"}${block}\n` : `${block}\n`;
	if (more.length) throw new Error("The description has more than one reading order. Remove the wrong one in GitLab first.");
	if (!old.finished) throw new Error(`The reading order in the description has no line ${endLine}. Repair that in GitLab first, because it is not clear what belongs to it.`);
	return `${description.slice(0, old.from)}${block}${/\r?\n$/.exec(description.slice(old.from, old.to))?.[0] ?? ""}${description.slice(old.to)}`;
}
/** The new lines of a diff, to choose lines from: "12, 32-38". */
function newLines(diff) {
	const ranges = [];
	let at = 0;
	for (const line of diff.split("\n")) {
		const start = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(line);
		if (start) at = Number(start[1]);
		else if (line[0] === "+") {
			const last = ranges[ranges.length - 1];
			if (last?.[1] === at - 1) last[1] = at;
			else ranges.push([at, at]);
			at++;
		} else if (line[0] === " ") at++;
	}
	const shown = ranges.slice(0, 12).map(([a, b]) => a === b ? `${a}` : `${a}-${b}`).join(", ");
	return ranges.length > 12 ? `${shown}, and ${ranges.length - 12} more` : shown;
}
// src/skill/reading-order.ts
/** The script of the skill `reading-order`. It uses the login of glab, and never reads a token. */
var help = `Use:
  node reading-order.mjs show <link>               the changed files, and the first line for your order
  node reading-order.mjs check <link> <order.md>   is the order complete, and can cairn read it?
  node reading-order.mjs save <link> <order.md>    check, and then put it in the description`;
var Stop = class extends Error {};
var stop = (message) => {
	throw new Stop(message);
};
function ask(host, method, path, body) {
	const args = [
		"api",
		"--hostname",
		host,
		"--method",
		method,
		"--include",
		path
	];
	if (body) args.push("--header", "Content-Type: application/json", "--input", "-");
	const env = {
		...process.env,
		NO_COLOR: "1",
		NO_PROMPT: "1",
		GLAB_CHECK_UPDATE: "false"
	};
	delete env.GLAB_DEBUG_HTTP;
	delete env.DEBUG;
	const run = spawnSync("glab", args, {
		input: body && JSON.stringify(body),
		env,
		maxBuffer: 1e9,
		timeout: 12e4
	});
	if (run.error && run.error.code === "ENOENT") stop("glab is not installed.");
	const answer = readAnswer(run.stdout ?? Buffer.alloc(0));
	if (!answer) return stop(method === "GET" ? "GitLab did not answer." : "GitLab did not answer. Run `show` to see if the order was saved.");
	if (answer.status === 401) stop(`glab is not signed in. Run: glab auth login --hostname ${host}`);
	if (answer.status >= 300) stop(`GitLab answered ${answer.status} on ${method} ${path.split("?")[0]}.`);
	return answer;
}
var json = (answer) => JSON.parse(answer.body.toString("utf8"));
var pathTo = (ref) => `projects/${encodeURIComponent(ref.project)}/merge_requests/${ref.iid}`;
var readMr = (ref) => {
	const mr = json(ask(ref.host, "GET", pathTo(ref)));
	return {
		description: String(mr.description ?? ""),
		head: String(mr.diff_refs?.head_sha ?? mr.sha),
		projectId: Number(mr.project_id),
		count: String(mr.changes_count ?? "")
	};
};
function readFiles(ref) {
	const files = [];
	for (let page = "1"; page;) {
		const answer = ask(ref.host, "GET", `${pathTo(ref)}/diffs?per_page=100&page=${page}`);
		files.push(...json(answer).map(toFile));
		const next = answer.headers.get("x-next-page") ?? "";
		page = Number(next) > Number(page) ? next : "";
	}
	return files;
}
function read(ref) {
	for (let turn = 0; turn < 3; turn++) {
		const mr = readMr(ref);
		const files = readFiles(ref);
		if (readMr(ref).head === mr.head) return {
			mr,
			files
		};
	}
	return stop("New commits keep coming in. Try again later.");
}
function show(ref) {
	const { mr, files } = read(ref);
	const [old, ...more] = findBlocks(mr.description);
	console.log(`${linkOf(ref)}\n${files.length} changed files${mr.count.endsWith("+") || Number(mr.count) > files.length ? ". GitLab does not give all files, because there are too many" : ""}\n`);
	console.log(`First line of the order:\n${startLine(mr.head)}\n`);
	console.log("Files, with the new lines in the new version:");
	for (const file of orderFiles(files)) {
		const about = [file.kind === "renamed" ? `renamed from ${file.oldPath}` : file.kind, file.kind === "deleted" ? "" : file.tooLarge ? "GitLab does not show this diff" : newLines(file.diff)];
		console.log(`- \`${pathOf(file)}\` (${about.filter(Boolean).join("; ")})`);
	}
	if (!old) return console.log("\nThe description has no reading order yet.");
	if (more.length || !old.finished) return console.log(`\nThe description has ${more.length ? "more than one reading order" : "a reading order without an end line"}. Repair that in GitLab first.`);
	const { skipped } = readingOrder(mr.description, files);
	console.log(`\nThe description has a reading order ${!old.head ? "without a commit" : sameCommit(old.head, mr.head) ? "for the latest commit" : `for the older commit ${old.head}. See what changed: git diff ${old.head.slice(0, 12)} ${mr.head.slice(0, 12)}`}. ${skipped.length} of its steps cannot be used now.`);
	console.log(`\n${mr.description.slice(old.from, old.to).trim()}`);
}
/** Gives the checked block. */
function check(ref, file) {
	let text = "";
	try {
		text = readFileSync(file, "utf8");
	} catch {
		stop(`Cannot read ${file}.`);
	}
	const { mr, files } = read(ref);
	const counts = /* @__PURE__ */ new Map();
	const lineCount = (path) => {
		const known = counts.get(path);
		if (known !== void 0) return known;
		const content = ask(ref.host, "GET", `projects/${encodeURIComponent(ref.project)}/repository/files/${encodeURIComponent(path)}/raw?ref=${mr.head}`).body.toString("utf8");
		const count = content ? content.replace(/\n$/, "").split("\n").length : 0;
		counts.set(path, count);
		return count;
	};
	const problems = problemsOf(text, files, mr.head, lineCount);
	if (problems.length) stop(`The order is not ready:\n${problems.map((p) => `- ${p}`).join("\n")}`);
	console.log(`The order is complete: ${files.length} files, and cairn can read every step.`);
	return {
		block: blockOf(text),
		files,
		head: mr.head
	};
}
function save(ref, file) {
	const { block, files, head } = check(ref, file);
	const now = readMr(ref);
	if (now.head !== head) stop("A new commit came in. Run `show` again.");
	const description = putBlock(now.description, block);
	const order = readingOrder(description, files);
	if (order.from !== "description" || order.skipped.length || order.warnings.length) stop("The order cannot be read in this description. Look at the end of the description in GitLab: is a code block or a comment still open there?");
	if (description === now.description) return console.log("The description already has this order.");
	const saved = json(ask(ref.host, "PUT", `projects/${now.projectId}/merge_requests/${ref.iid}`, { description }));
	if (String(saved.description).replace(/\r\n/g, "\n").trim() !== description.replace(/\r\n/g, "\n").trim()) stop("GitLab stored another text than cairn sent. Look at the description in GitLab.");
	console.log(`Saved: ${linkOf(ref)}`);
}
var [command, link, file, ...rest] = process.argv.slice(2);
try {
	const ref = parseLink(link ?? "");
	if (command === "show" && ref && !file) show(ref);
	else if (command === "check" && ref && file && !rest.length) check(ref, file);
	else if (command === "save" && ref && file && !rest.length) save(ref, file);
	else stop(link && !ref ? `This is not a link to a merge request: ${link}\n\n${help}` : help);
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
}
