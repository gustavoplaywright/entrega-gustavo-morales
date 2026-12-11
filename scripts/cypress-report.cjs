'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const reportGenerator = require('mochawesome-report-generator');

const root = path.resolve(__dirname, '..');
const reportDirectory = path.join(root, 'reports', 'cypress');
const reportFile = path.join(reportDirectory, 'index.html');
const runDirectory = path.join(
  root,
  'reports',
  `.cypress-run-${process.pid}`,
);
const cypressCli = path.join(root, 'node_modules', 'cypress', 'bin', 'cypress');

function mergeStats(reports) {
  const sum = (field) =>
    reports.reduce((total, report) => total + (report.stats[field] || 0), 0);
  const starts = reports
    .map((report) => Date.parse(report.stats.start))
    .filter(Number.isFinite);
  const ends = reports
    .map((report) => Date.parse(report.stats.end))
    .filter(Number.isFinite);
  const start = starts.length ? Math.min(...starts) : Date.now();
  const end = ends.length ? Math.max(...ends) : start;
  const tests = sum('tests');
  const passes = sum('passes');
  const pending = sum('pending');

  return {
    suites: sum('suites'),
    tests,
    passes,
    pending,
    failures: sum('failures'),
    testsRegistered: sum('testsRegistered'),
    passPercent: tests ? (passes / tests) * 100 : 0,
    pendingPercent: tests ? (pending / tests) * 100 : 0,
    other: sum('other'),
    hasOther: reports.some((report) => report.stats.hasOther),
    skipped: sum('skipped'),
    hasSkipped: reports.some((report) => report.stats.hasSkipped),
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
    duration: end - start,
  };
}

async function createReport() {
  const jsonFiles = fs
    .readdirSync(runDirectory)
    .filter((file) => file.endsWith('.json'))
    .sort();
  if (!jsonFiles.length) {
    throw new Error('Cypress did not produce any Mochawesome JSON reports.');
  }

  const reports = jsonFiles.map((file) =>
    JSON.parse(fs.readFileSync(path.join(runDirectory, file), 'utf8')),
  );
  const mergedReport = {
    stats: mergeStats(reports),
    results: reports.flatMap((report) =>
      Array.isArray(report.results)
        ? report.results.filter((result) => result !== false)
        : [],
    ),
    meta: reports[0].meta || {},
  };

  fs.mkdirSync(reportDirectory, { recursive: true });
  await reportGenerator.create(mergedReport, {
    reportDir: reportDirectory,
    reportFilename: 'index',
    reportTitle: 'Cypress execution report',
    reportPageTitle: 'Cypress execution report',
    inline: true,
    charts: true,
    overwrite: true,
  });
}

async function main() {
  fs.mkdirSync(path.dirname(runDirectory), { recursive: true });
  fs.mkdirSync(runDirectory, { recursive: true });
  fs.rmSync(reportFile, { force: true });

  const reporterOptions = [
    `reportDir=${path.relative(root, runDirectory).replace(/\\/g, '/')}`,
    'reportFilename=mochawesome',
    'overwrite=false',
    'html=false',
    'json=true',
  ].join(',');
  const result = spawnSync(
    process.execPath,
    [
      cypressCli,
      'run',
      '--reporter',
      'mochawesome',
      '--reporter-options',
      reporterOptions,
      ...process.argv.slice(2),
    ],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );

  if (result.error) {
    throw result.error;
  }

  try {
    await createReport();
    console.log(`\nHTML report created: ${path.relative(root, reportFile)}`);
  } catch (error) {
    console.error(`Could not create the HTML report: ${error.message}`);
    console.error(`Raw Cypress reports are available in: ${runDirectory}`);
    process.exitCode = result.status || 1;
    return;
  }

  fs.rmSync(runDirectory, { recursive: true, force: true });
  process.exitCode = result.status || 0;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
