#!/usr/bin/env node
/**
 * Deterministic SyncVoice manifest extractor for CUDA Lab's ELI5 Voice Copilot.
 * Bundles `src/copilot/scripts/index.ts` in-memory via Vite's esbuild and writes
 * `.syncvoice/project.json` atomically in stable sorted order per SyncVoice contract v1.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

async function main() {
  const bundled = await build({
    entryPoints: [path.join(ROOT, 'src/copilot/scripts/index.ts')],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
  });

  const dataUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`;
  const mod = await import(dataUrl);
  const clips = mod.ALL_COPILOT_CLIPS;
  const voice = mod.TEACHER_VOICE;

  const entries = clips
    .map((clip) => ({
      externalId: clip.id,
      scene: clip.scene,
      speaker: 'Copilot',
      text: clip.text,
      locale: 'en-US',
      voice,
      direction: clip.direction,
      sourceFile: 'src/copilot/scripts/index.ts',
      sourceKey: clip.id,
    }))
    .sort((a, b) => a.externalId.localeCompare(b.externalId));

  const manifest = {
    version: 1,
    project: {
      id: 'cuda-lab-copilot',
      name: 'CUDA Lab ELI5 Voice Copilot',
      sourceLocale: 'en-US',
      targetEngine: 'web',
      assetRoot: 'public/assets/syncvoice',
      audioFormat: 'mp3',
    },
    entries,
  };

  const outDir = path.join(ROOT, '.syncvoice');
  await fs.mkdir(outDir, { recursive: true });
  const outPath = path.join(outDir, 'project.json');
  const tmpPath = `${outPath}.${process.pid}.tmp`;
  await fs.writeFile(tmpPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  await fs.rename(tmpPath, outPath);

  console.log(`Wrote ${entries.length} deterministic SyncVoice entries to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
