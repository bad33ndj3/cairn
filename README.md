<img src="assets/icon.svg" width="64" height="64" alt="">

# cairn

Created in [T3 Code](https://t3.codes).

## How we work

Every change starts as an [OpenSpec](https://github.com/Fission-AI/OpenSpec) proposal in `openspec/changes/`. OpenSpec keeps proposals, specs and tasks as Markdown files in the repository. Use version 2.4.1 or newer:

```bash
npm install -g @fission-ai/openspec@2.4.1
openspec validate --all --strict
```

The skills for coding agents are in `.agents/skills/`. Claude Code finds them through links in `.claude/skills/`.
