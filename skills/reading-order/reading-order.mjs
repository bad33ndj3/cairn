// Made by scripts/build.mjs from src/skill/. Do not change this file.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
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
var cut = (text, length = most.text) => text.length > length ? `${text.slice(0, length)}…` : text;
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
function readStep(line, heading) {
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
	if (!rest && heading) return {
		level,
		name,
		text: ""
	};
	if (!text) return {
		why: "reason",
		path
	};
	return {
		level,
		name,
		text: cut(text)
	};
}
/** The lines that fold the block on GitLab, and its name above it. They say nothing about the order. */
var isFrame = (line) => /^ {0,3}(?:<details>|<\/details>|(?:<details>)?<summary> *reading order *<\/summary>|#{1,6} +reading order)$/i.test(line);
/** Every line that is not a frame, so no words of the author get lost. A v2 heading applies up to the next heading. Only an explicit reason can replace a file reason. */
function* entries(block) {
	let heading;
	let number = 0;
	let section = 0;
	for (const raw of block.lines) {
		const line = raw.trimEnd();
		const words = cut(line.trim());
		if (!line) continue;
		if (/^ {0,3}#{1,6} /.test(line)) {
			if (block.version === 2) heading = void 0;
			if (isFrame(line)) continue;
			if (block.version !== 2 || !/^ {0,3}### /.test(line)) {
				yield {
					number: number + 1,
					words,
					step: { why: "heading" }
				};
				continue;
			}
			const title = line.trim().slice(4);
			const at = title.indexOf(":");
			const name = at > 0 && title.slice(0, at).trim();
			const reason = title.slice(at + 1).trim();
			if (name && reason) heading = {
				number: ++section,
				name: cut(name, 300),
				reason: cut(reason)
			};
			yield heading ? {
				number: number + 1,
				words,
				heading
			} : {
				number: ++number,
				words,
				step: { why: "format" }
			};
			continue;
		}
		if (!isFrame(line)) yield {
			number: ++number,
			words,
			step: readStep(line, heading),
			heading
		};
	}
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
	if (block.version !== 1 && block.version !== 2) return own(["version", ...warnings]);
	if (!block.finished) return own(["unfinished", ...warnings]);
	const byNew = new Map(files.map((f) => [f.newPath, f]));
	const byOld = new Map(files.map((f) => [f.oldPath, f]));
	const find = (path) => byNew.get(path) ?? byOld.get(path);
	const listed = /* @__PURE__ */ new Map();
	const skipped = [];
	const parsed = [];
	const invalid = /* @__PURE__ */ new Map();
	/** The lines of each heading, with its own line first. */
	const written = /* @__PURE__ */ new Map();
	const used = /* @__PURE__ */ new Set();
	for (const { number, words, step, heading } of entries(block)) {
		if (heading && !step) written.set(heading, {
			step: number,
			lines: [words]
		});
		if (!step) continue;
		if (heading) written.get(heading).lines.push(words);
		if ("why" in step) {
			skipped.push({
				step: number,
				...step,
				words
			});
			continue;
		}
		const colon = step.name.lastIndexOf(":");
		const lines = colon > 0 ? readLines(step.name.slice(colon + 1)) : void 0;
		let file = find(lines ? step.name.slice(0, colon) : step.name);
		const whole = !file && lines ? find(step.name) : void 0;
		file ??= whole;
		if (!file) {
			if (heading && invalid.has(heading)) continue;
			const missing = {
				step: number,
				...heading && { heading: heading.name },
				why: "not-changed",
				path: (lines ? step.name.slice(0, colon) : step.name).slice(0, 300),
				words
			};
			if (heading) invalid.set(heading, missing);
			skipped.push(missing);
			continue;
		}
		const reason = {
			level: step.level,
			text: step.text || heading.reason,
			lines: whole ? [] : lines ?? []
		};
		parsed.push({
			words,
			file,
			step,
			reason,
			number,
			heading
		});
	}
	for (const [heading, rows] of Map.groupBy(parsed, (item) => item.heading)) {
		if (heading && invalid.has(heading)) continue;
		if (heading) rows.sort((a, b) => Number(!a.step.text) - Number(!b.step.text));
		for (const { words, file, step, reason, number } of rows) {
			const known = listed.get(file);
			if (heading && (!known || !step.text && known.reasons.length < most.reasons)) used.add(heading);
			if (!known) listed.set(file, {
				file,
				level: step.level,
				reasons: [reason],
				...heading && {
					heading,
					shared: !step.text
				}
			});
			else if (known.reasons.length >= most.reasons) skipped.push({
				step: number,
				why: "too-many",
				path: pathOf(file),
				words
			});
			else {
				known.reasons.push(reason);
				if (levels.indexOf(step.level) < levels.indexOf(known.level)) known.level = step.level;
			}
		}
	}
	for (const [heading, { step, lines }] of written) {
		if (used.has(heading)) continue;
		const missing = invalid.get(heading);
		if (missing) missing.words = cut(lines.join("\n"), 10 * most.text);
		else skipped.push({
			step,
			why: "heading",
			words: lines[0]
		});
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
	heading: "there is a heading without files before it. Leave it out.",
	level: `"${level}" is not a level. Use high, medium, low or skip.`,
	reason: `there is no reason after \`${path}\`.`,
	"not-changed": `\`${path}\` is not changed in this diff.`,
	"too-many": `too many steps for \`${path}\`.`
}[why]}`;
/**
* Says what is wrong with an order. An empty list means that cairn reads every step.
* `lineCount` gives the number of lines in the new version of a file.
*/
function problemsOf(text, files, head, lineCount) {
	const block = blockOf(text);
	if (!block) return [`The file must have one block: a head commit, the steps, and then ${endLine}`];
	const order = readingOrder(block, files);
	const problems = order.skipped.map(whySkipped);
	if (order.warnings.includes("version")) problems.push("The first line must start with <!-- cairn:v1 or <!-- cairn:v2");
	if (order.warnings.includes("empty")) problems.push("There is no step.");
	if (order.from === "description") {
		if (!order.head) problems.push("The first line does not name a commit. Use the current head SHA.");
		else if (!sameCommit(order.head, head)) problems.push(`The order is for commit ${order.head.slice(0, 8)}, but the latest is ${head.slice(0, 8)}. Update the steps and head SHA.`);
	}
	for (const heading of new Set(order.files.map((f) => f.heading))) {
		if (!heading) continue;
		const text = `${heading.name}: ${heading.reason}`;
		if (text.length > longest) problems.push(`Heading ${heading.number} is too long. Use at most ${longest} characters.`);
		if (/(^|[^\w/])@\w/.test(text)) problems.push(`Heading ${heading.number}: Names after an @ may notify people. Leave it out.`);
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
			if (/(^|[^\w/])@\w/.test(prose)) problems.push(`\`${path}\`: Names after an @ may notify people. Write it between backticks, or leave it out.`);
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
// src/skill/reading-order.ts
var git = (...args) => execFileSync("git", args, {
	encoding: "utf8",
	maxBuffer: 67108864
});
function check(base, description) {
	const head = git("rev-parse", "HEAD").trim();
	const fields = git("diff", "--name-status", "-z", "--find-renames", `${git("rev-parse", "--verify", "--end-of-options", `${base}^{commit}`).trim()}...${head}`, "--").split("\0");
	const files = [];
	for (let i = 0; i < fields.length - 1;) {
		const status = fields[i++];
		const old = fields[i++];
		const renamed = status.startsWith("R");
		files.push({
			oldPath: old,
			newPath: renamed ? fields[i++] : old,
			kind: renamed ? "renamed" : status === "A" ? "new" : status === "D" ? "deleted" : "changed",
			diff: "",
			tooLarge: false,
			noLines: false
		});
	}
	const lines = /* @__PURE__ */ new Map();
	return problemsOf(readFileSync(description, "utf8"), files, head, (path) => {
		if (!lines.has(path)) {
			const text = git("cat-file", "blob", `${head}:${path}`);
			lines.set(path, text ? text.replace(/\n$/, "").split("\n").length : 0);
		}
		return lines.get(path);
	});
}
try {
	const [base, description] = process.argv.slice(2);
	if (process.argv.length !== 4) throw new Error("Usage: node reading-order.mjs <base-ref> <description.md>");
	const problems = check(base, description);
	if (problems.length) throw new Error(problems.join("\n"));
	console.log("cairn can read every step.");
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
}
