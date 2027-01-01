// Checks that the files in the pull request contain what the pull request lists.
// The AI answers and the GitHub call are stand-ins, so no keys or network are needed.
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const matter = require('gray-matter')

const GitHubPRTool = require('../src/tools/githubPRTool')
const SEOAgent = require('../src/agents/keywordExtractionAgent')
const TaxonomyAgent = require('../src/agents/topicTaxonomyAgent')
const ChunkingAgent = require('../src/agents/documentChunkingOptimizerAgent')
const EnhanceMetadataTask = require('../src/tasks/enhanceMetadataTask')

const startFolder = process.cwd()
let folder

before(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ragasaurus-'))
  process.chdir(folder)
})

after(() => {
  process.chdir(startFolder)
  fs.rmSync(folder, { recursive: true, force: true })
})

async function enhance(original) {
  fs.writeFileSync('setup.md', original)
  let sent
  GitHubPRTool.prototype.createEnhancementPR = async files => {
    sent = files
    return { success: true, prNumber: 1, prUrl: 'x', branch: 'b' }
  }
  SEOAgent.prototype.generateSEOMetadata = async () => ({
    description: 'How to set up.',
    keywords: ['setup', 'install'],
    seoScore: 85,
  })
  TaxonomyAgent.prototype.generateTopicTaxonomy = async () => ({
    topics: ['configuration'],
    difficulty: 'beginner',
    taxonomyScore: 80,
  })
  ChunkingAgent.prototype.generateRestructuringPlan = async () => ({
    actions: [
      {
        type: 'add_heading',
        level: 2,
        text: 'Before you start',
        insertAfter: 'This page explains setup.',
      },
    ],
    scoreImprovement: 5,
  })

  const task = new EnhanceMetadataTask()
  task.agents = [new SEOAgent(), new TaxonomyAgent(), new ChunkingAgent()]
  const result = await task.execute({
    processedFiles: [{ title: 'Setup', path: 'setup.md' }],
  })
  assert.equal(result.success, true)
  return { file: matter(sent[0].enhancedContent), improvements: sent[0].improvements }
}

test('keywords, topics and new headings all reach the file in the pull request', async () => {
  const original = '---\ntitle: Setup\n---\n\nThis page explains setup.\n'
  const { file, improvements } = await enhance(original)

  assert.ok(improvements.includes('Added target keywords'))
  assert.deepEqual(file.data.keywords, ['setup', 'install'])
  assert.ok(improvements.includes('Added topic categorization'))
  assert.deepEqual(file.data.topics, ['configuration'])
  assert.equal(file.data.difficulty, 'beginner')
  assert.equal(file.data.description, 'How to set up.')
  assert.match(file.content, /## Before you start/)

  assert.equal(file.data.title, 'Setup')
  assert.equal(fs.readFileSync('setup.md', 'utf8'), original) // only the PR changes
})

test('metadata the author already wrote is kept', async () => {
  const { file, improvements } = await enhance(
    '---\ntitle: Setup\nkeywords:\n  - my-keyword\n---\n\nThis page explains setup.\n',
  )
  assert.deepEqual(file.data.keywords, ['my-keyword'])
  assert.ok(!improvements.includes('Added target keywords'))
  assert.deepEqual(file.data.topics, ['configuration'])
})
