import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'nogyaan-release-'));
const serverPath = path.resolve(process.argv[2] || 'dist/index.js');
let client;

async function connect() {
  client = new Client({ name: 'nogyaan-release-test', version: '1.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [serverPath],
    env: {
      NOGYAAN_WORKSPACE: workspace,
      NOGYAAN_STUDIO_PORT: '0',
      ANTHROPIC_API_KEY: '',
      OPENAI_API_KEY: ''
    },
    stderr: 'inherit'
  });
  await client.connect(transport, { timeout: 10000 });
}

const session_id = 'release-fixture';
async function call(name, args = {}, expectedError) {
  const result = await client.callTool({ name, arguments: { session_id, ...args } }, undefined, { timeout: 10000 });
  const text = result.content[0].text;
  if (expectedError) {
    assert.equal(result.isError, true);
    assert.match(text, expectedError);
    return;
  }
  assert.ok(!result.isError, text);
  return JSON.parse(text.slice(text.indexOf('{')));
}

try {
  await connect();
  assert.ok((await client.listTools()).tools.some(tool => tool.name === 'compile_sota_prompt'));
  await call('init_brief', { company: 'Fixture', product: 'Suitcase', goal: 'Show a returning traveler' });
  await call('lock_core_theme', { chosen_theme_id: '1', theme_title: 'Return', theme_premise: 'Returning to family' });
  for (let number = 1; number <= 4; number++) {
    await call('branch_scene', {
      action: 'commit', scene_number: number, chosen_option_id: '1',
      chosen_narrative_summary: `Maya moves with the suitcase in scene ${number}.`
    });
  }
  await call('lock_assets', {
    characters: [{ id: 'CHAR_01', name: 'Maya', appearancePrompt: 'Maya wears a green coat' }],
    environments: [{ id: 'BG_01', name: 'Station', environmentPrompt: 'A railway station under rain' }],
    product: { id: 'PROD_01', name: 'Suitcase', packagingAppearance: 'Blue hard shell' }
  });

  const shot = { scene_id: 'SCENE_01', shot_id: 'SHOT_01' };
  const oldPitch = await call('pitch_shot_concepts', shot);
  const chosen = 'Maya opens a red umbrella next to the blue suitcase.';
  const pitch = await call('pitch_shot_concepts', { ...shot, concepts: [
    { visual_intent: 'Rejected first idea' }, { visual_intent: chosen }, { visual_intent: 'Rejected third idea' }
  ] });
  assert.notEqual(oldPitch.pitch_id, pitch.pitch_id);
  assert.equal((await call('get_nogyaan_state')).pending_shot_concepts, undefined);
  await client.close();
  await connect();
  await call('compile_sota_prompt', { ...shot, selected_option: '2', pitch_id: oldPitch.pitch_id }, /no longer current/);
  const selected = await call('compile_sota_prompt', { ...shot, selected_option: '2', pitch_id: pitch.pitch_id });
  assert.equal(selected.shot.visual_intent, chosen);
  const state = await call('get_nogyaan_state');
  assert.equal(state.scenes.length, 4);
  assert.equal(state.scenes[0].shots.SHOT_01.visual_intent, chosen);
  assert.doesNotMatch(JSON.stringify(state), /Rejected (first|third) idea/);
  await call('compile_sota_prompt', { ...shot, selected_option: '2', pitch_id: pitch.pitch_id }, /no longer current/);
  if (process.argv.includes('--browser')) {
    const { chromium } = await import('playwright');
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.goto(selected.studio_url, { waitUntil: 'domcontentloaded' });
      await page.getByText(chosen, { exact: false }).first().waitFor({ timeout: 20000 });
      const revised = 'Maya closes the umbrella beside the blue suitcase.';
      await call('compile_sota_prompt', { ...shot, selected_option: revised, visual_intent: revised });
      await page.getByText(revised, { exact: false }).first().waitFor({ timeout: 10000 });
      const pdf = await page.request.get(new URL('/api/v2/export-pdf?session=' + session_id, selected.studio_url).href);
      assert.equal(pdf.status(), 200);
      assert.match(pdf.headers()['content-disposition'], /nogyaan-.*-treatment\.pdf/);
      assert.equal((await pdf.body()).subarray(0, 5).toString(), '%PDF-');
    } finally {
      await browser.close();
    }
  }
  assert.equal((await call('finalize_storyboard')).workflow_complete, true);
  console.log('NoGyaan passed the complete stdio workflow, including restart and stale pitch handling.');
} finally {
  try {
    await client?.close();
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
  }
}
