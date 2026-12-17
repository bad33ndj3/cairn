import type { FullConfig, Reporter, TestCase, TestResult, TestStep } from '@playwright/test/reporter'
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

export default class Evidence implements Reporter {
  folder = ''
  build = ''
  onBegin(config: FullConfig) {
    this.folder = config.projects[0].outputDir
    this.build = readFileSync('out/source', 'utf8')
    mkdirSync(this.folder, { recursive: true })
    console.log('Evidence:', this.folder)
  }

  onTestEnd(test: TestCase, result: TestResult) {
    const { file, line } = test.location
    const title = test.title.replace(/[^a-zA-Z0-9 ]/g, '.')
    const repeat = `npm run test:app -- ${relative(process.cwd(), file)}:${line} -g '${title}$'`
    const steps: string[] = []
    function visit(step: TestStep) {
      if (['test.step', 'pw:api', 'expect'].includes(step.category)) {
        const at = step.location
        steps.push(at ? `${step.title} (${relative(process.cwd(), at.file)}:${at.line})` : step.title)
      }
      step.steps.forEach(visit)
    }
    result.steps.forEach(visit)
    const entry = {
      build: this.build, scenario: test.titlePath().filter(Boolean), repeat, steps,
      observations: result.annotations.map((a) => a.description), result: result.status,
      errors: result.errors.map((e) => e.message),
    }
    appendFileSync(join(this.folder, 'report.jsonl'), JSON.stringify(entry) + '\n')
    if (result.status !== 'passed') console.error(`Repeat: ${repeat}\nEvidence: ${this.folder}`)
  }
}
