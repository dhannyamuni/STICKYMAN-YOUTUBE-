import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

import { runDoctorChecks } from '../server/doctor.ts';

async function main() {
  console.log('\nStickman Video Director — Environment Doctor\n');
  const report = await runDoctorChecks();

  for (const check of report.checks) {
    const tag =
      check.status === 'ready'
        ? '[OK]     '
        : check.required
          ? '[MISSING]'
          : '[OFFLINE]';
    const ver = check.version ? ` (${check.version})` : '';
    console.log(`${tag} ${check.label}${ver}`);
    console.log(`          ${check.details}`);
    if (check.status !== 'ready') {
      console.log(`          macOS:   ${check.fixCommands.macOS}`);
      console.log(`          Linux:   ${check.fixCommands.linux}`);
      console.log(`          Windows: ${check.fixCommands.windows}`);
    }
    console.log('');
  }

  console.log(
    `Storyboard LLM Provider: ${report.llmProvider} (${
      report.llmProvider === 'auto'
        ? 'dual routing: Gemini API + Ollama fallback'
        : 'local Ollama / offline parser'
    })`,
  );
  console.log(`Ollama Endpoint:         ${report.ollamaBaseUrl} (model: ${report.ollamaModel})`);

  if (report.allRequiredReady) {
    console.log('\nAll required rendering tools are installed. Run `bun run dev` (or `npm run dev`) to launch the studio.\n');
    process.exit(0);
  } else {
    console.log('\nOne or more required tools are missing. Install them above and re-run `bun run doctor` (or `npm run doctor`).\n');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Doctor check failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
