import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PORT = 4173;
const BASE_URL = `http://127.0.0.1:${PORT}/`;
const SCREENSHOT_DIR = process.env.AUDIT_SCREENSHOT_DIR || '';

function startPreviewServer() {
  const viteBin = path.resolve(process.cwd(), 'node_modules/vite/bin/vite.js');
  return spawn(
    process.execPath,
    [viteBin, 'preview', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'],
    {
      cwd: process.cwd(),
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Preview server did not start within ${timeoutMs}ms`);
}

async function launchBrowser() {
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel, headless: true });
    } catch {
      // try next installed browser channel
    }
  }
  return await chromium.launch({ headless: true });
}

async function runAudit() {
  const server = startPreviewServer();
  let browser;
  const failures = [];
  const summary = {
    labsChecked: 0,
    rampsChecked: 0,
    mobileOverflowLabs: [],
    desktopOverflowLabs: [],
    consoleErrors: [],
    pageErrors: [],
    textInputsFound: [],
    solvedFlowChecks: [],
  };

  try {
    await waitForServer(BASE_URL);
    browser = await launchBrowser();

    if (SCREENSHOT_DIR) {
      fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    }

    // ==================== 1. MOBILE PORTRAIT AUDIT (390x844) ====================
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });
    const page = await mobileCtx.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        summary.consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      summary.pageErrors.push(String(err));
    });

    // Check Home on mobile
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('h1');
    await page.getByRole('radio', { name: /Systems \/ performance/i }).click();
    await page.getByRole('button', { name: 'Expand all', exact: true }).click();
    const homeOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    if (homeOverflow) failures.push('Mobile overflow on HomeView');
    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'home-mobile.png'), fullPage: false });
    }

    // Check Concept Map on mobile (9 modules)
    await page.getByRole('button', { name: 'View curriculum map', exact: true }).click();
    await page.waitForSelector('text=CUDA Concept & Bottleneck Map');
    await page.waitForSelector('text=Modern AI & Multi-GPU');
    const mapOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    if (mapOverflow) failures.push('Mobile overflow on ConceptMapView');

    // Check ALL 6 Prerequisite Refreshers
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    const rampTitles = [
      'Bytes, Floats & Cache Lines',
      'Pointers & Base + Offset',
      'Matrix Multiply Geometry',
      'FP32 vs. FP16 vs. BF16 Bits',
      'Binary, Powers of 2 & Warp Bitmasks',
      'Latency vs. Bandwidth Pipe',
    ];
    for (const rTitle of rampTitles) {
      await page.getByText(rTitle, { exact: true }).click();
      await page.waitForSelector('[role="dialog"]');
      const rampTextInputs = await page.locator('[role="dialog"] input[type="text"], [role="dialog"] textarea').count();
      if (rampTextInputs > 0) {
        summary.textInputsFound.push(`Ramp:${rTitle}`);
      }
      const rampOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2
      );
      if (rampOverflow) failures.push(`Mobile overflow on Ramp ${rTitle}`);
      if (SCREENSHOT_DIR && rTitle.includes('Bitmasks')) {
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'ramp-bits-mobile.png'), fullPage: false });
      }
      await page.getByRole('button', { name: 'Return to Lab', exact: true }).click();
      summary.rampsChecked++;
    }

    // Check ALL 36 Bespoke Labs on Mobile
    const screenshotLabs = new Set([6, 20, 32, 33, 34, 35, 36]);

    for (let n = 1; n <= 36; n++) {
      const labId = `lab-${String(n).padStart(2, '0')}`;
      await page.goto(`${BASE_URL}#/lab/${labId}`, { waitUntil: 'networkidle' });
      await page.waitForSelector('main.workbench-layout');

      // Verify zero text inputs / textareas
      const textInputCount = await page.locator('input[type="text"], textarea').count();
      if (textInputCount > 0) {
        summary.textInputsFound.push(labId);
      }

      // Verify mobile viewport fit (zero horizontal page overflow)
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2
      );
      if (hasOverflow) {
        summary.mobileOverflowLabs.push(labId);
      }

      // Verify all 3 Explanation Depth buttons
      for (const depthLabel of ['Intuition', 'Mechanism', 'Silicon']) {
        await page.getByRole('button', { name: depthLabel, exact: true }).click();
      }
      await page.getByRole('button', { name: 'Mechanism', exact: true }).click();

      // Verify Stage 2, Stage 3, Stage 1
      await page.locator('.stepper .step').nth(1).click();
      await page.locator('.stepper .step').nth(2).click();
      await page.locator('.stepper .step').nth(0).click();

      // Verify mobile Code / GPU SASS Inspector sheet opens, toggles SASS <-> CUDA, and closes
      await page.locator('.mobile-dock').getByRole('button', { name: 'Code' }).click();
      await page.waitForSelector('[role="dialog"]');
      await page.locator('[role="dialog"]').getByRole('button', { name: 'GPU SASS', exact: true }).click();
      await page.locator('[role="dialog"]').getByRole('button', { name: 'CUDA C++', exact: true }).click();
      await page.getByRole('button', { name: 'Close inspector' }).click();

      if (SCREENSHOT_DIR && screenshotLabs.has(n)) {
        await page.waitForTimeout(120);
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, `${labId}-mobile.png`),
          fullPage: false,
        });
      }

      summary.labsChecked++;
    }

    // ==================== 2. REAL SOLVE, MULTI-GPU, MODULE 9 & RECEIPT VERIFICATION ====================
    // Solve Lab 33 Stage 3 (FlashAttention fused online at N=16384)
    await page.goto(`${BASE_URL}#/lab/lab-33`, { waitUntil: 'networkidle' });
    await page.locator('.stepper .step').nth(2).click();
    await page.getByRole('button', { name: /FlashAttention Online SRAM Fusion/i }).click();
    await page.waitForSelector('text=Lab 33 complete');
    summary.solvedFlowChecks.push('lab-33 FlashAttention stage 3 complete');

    // Solve Lab 34 Stage 3 (Switch Target GPU to Laptop 4060M + INT4)
    await page.goto(`${BASE_URL}#/lab/lab-34`, { waitUntil: 'networkidle' });
    await page.locator('.stepper .step').nth(2).click();
    await page.getByRole('button', { name: '4060M', exact: true }).click();
    await page.getByRole('button', { name: /INT4 \(4-bit\)/i }).click();
    await page.waitForSelector('text=Lab 34 complete');
    summary.solvedFlowChecks.push('lab-34 Multi-GPU 4060M + INT4 complete');

    // Solve Lab 35 Stage 3 (Hopper TMA Warp-Specialized + 3 Ring Stages)
    await page.goto(`${BASE_URL}#/lab/lab-35`, { waitUntil: 'networkidle' });
    await page.locator('.stepper .step').nth(2).click();
    await page.getByRole('button', { name: '3 Stages', exact: true }).click();
    await page.waitForSelector('text=Lab 35 complete');
    summary.solvedFlowChecks.push('lab-35 Hopper TMA 3-stage ring complete');

    // Verify Mastery Report Modal
    await page.getByRole('button', { name: 'Progress report' }).click();
    await page.waitForSelector('text=CUDA Lab Mastery Receipt');
    if (SCREENSHOT_DIR) {
      await page.waitForTimeout(120);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'mastery-receipt-mobile.png'), fullPage: false });
    }

    await mobileCtx.close();

    // ==================== 3. DESKTOP AUDIT (1280x800) ====================
    const desktopCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });
    const dPage = await desktopCtx.newPage();
    dPage.on('console', (msg) => {
      if (msg.type() === 'error') summary.consoleErrors.push(`desktop: ${msg.text()}`);
    });
    dPage.on('pageerror', (err) => {
      summary.pageErrors.push(`desktop: ${String(err)}`);
    });

    for (let n = 1; n <= 36; n++) {
      const labId = `lab-${String(n).padStart(2, '0')}`;
      await dPage.goto(`${BASE_URL}#/lab/${labId}`, { waitUntil: 'networkidle' });
      await dPage.waitForSelector('aside.workbench-side');
      if (n === 1 || n === 13 || n === 32 || n === 33 || n === 36) {
        await dPage.locator('aside.workbench-side').getByRole('button', { name: 'GPU SASS', exact: true }).click();
      }
      const overflow = await dPage.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2
      );
      if (overflow) summary.desktopOverflowLabs.push(labId);
      if (SCREENSHOT_DIR && (n === 32 || n === 33 || n === 36)) {
        await dPage.waitForTimeout(120);
        await dPage.screenshot({
          path: path.join(SCREENSHOT_DIR, `${labId}-desktop.png`),
          fullPage: false,
        });
      }
    }
    await desktopCtx.close();

    // Aggregate failures
    if (summary.consoleErrors.length > 0) failures.push(`Console errors: ${summary.consoleErrors.join('; ')}`);
    if (summary.pageErrors.length > 0) failures.push(`Page errors: ${summary.pageErrors.join('; ')}`);
    if (summary.textInputsFound.length > 0) failures.push(`Forbidden text inputs: ${summary.textInputsFound.join(', ')}`);
    if (summary.mobileOverflowLabs.length > 0) failures.push(`Mobile overflow labs: ${summary.mobileOverflowLabs.join(', ')}`);
    if (summary.desktopOverflowLabs.length > 0) failures.push(`Desktop overflow labs: ${summary.desktopOverflowLabs.join(', ')}`);

    console.log('\n=== CUDA LAB E2E AUDIT SUMMARY ===');
    console.log(JSON.stringify(summary, null, 2));

    if (failures.length > 0) {
      console.error('\nAUDIT FAILED:\n - ' + failures.join('\n - '));
      process.exitCode = 1;
    } else {
      console.log('\nALL E2E AUDIT GATES PASSED (0 errors, 0 text inputs, 0 overflows, all 36 labs + 6 refreshers + SASS + Multi-GPU verified).');
    }
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }
}

runAudit().catch((err) => {
  console.error(err);
  process.exit(1);
});
