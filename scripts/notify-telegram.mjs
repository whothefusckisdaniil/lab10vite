#!/usr/bin/env node
/**
 * Every finished GitHub Actions run → a Telegram message (.github/workflows/notify.yml).
 *
 *   ✅ the run went through: how long, what started it, its steps, the end of its log
 *   ❌ it failed: the step that failed and the end of that step's log
 *   ⚪️ cancelled / skipped
 *
 * A run that went through comes silently; a failure rings. Needs the
 * repository secrets TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID; without them it
 * says so in the log and stops without failing. GitHub already masks secrets
 * in logs, and nothing but the run's own public log is sent.
 *
 *   RUN_ID=… GITHUB_REPOSITORY=owner/repo GITHUB_TOKEN=… node scripts/notify-telegram.mjs
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MAX = 4000; // Telegram's limit is 4096 characters
const TAIL = 25;

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** "1h 3m", "4m 12s", "9s". */
export function duration(fromIso, toIso) {
  const s = Math.max(0, Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}h ${m}m` : m ? `${m}m ${r}s` : `${r}s`;
}

/** A log without the runner's timestamps, ANSI colours and empty lines; the last `n` lines. */
export function tail(text, n = TAIL) {
  return String(text)
    .split(/\r?\n/)
    .map((l) => l.replace(/^﻿?\d{4}-\d\d-\d\dT[\d:.]+Z ?/, '').replace(/\x1b\[[0-9;]*m/g, '').trimEnd())
    .filter((l) => l && !/^##\[(group|endgroup)\]/.test(l))
    .slice(-n)
    .join('\n');
}

const ICON = { success: '✅', failure: '❌', cancelled: '⚪️', skipped: '⚪️', timed_out: '⏱', action_required: '⚠️' };
const STEP_ICON = { success: '✓', failure: '✗', skipped: '–', cancelled: '–' };
/** Steps every job has: left out of the list. */
const BORING = /^(Set up job|Complete job|Post |Run actions\/(checkout|setup-node)|Install dependencies)/;

/**
 * The message for one run. `jobs`: the run's jobs with their steps;
 * `logs`: step logs by "job/step number" (the end of the failed step's, or
 * of the job's last real step when it went through).
 */
export function message(run, jobs, logs = {}) {
  const ok = run.conclusion === 'success';
  const head = `${ICON[run.conclusion] ?? '❔'} <b>${esc(run.name)}</b> — ${esc(run.conclusion ?? run.status)}`;
  const meta = [
    `${duration(run.run_started_at ?? run.created_at, run.updated_at)} · ${esc(run.event)}${run.run_attempt > 1 ? ` · attempt ${run.run_attempt}` : ''}`,
    run.head_commit?.message ? `<i>${esc(run.head_commit.message.split('\n')[0].slice(0, 120))}</i>` : '',
  ].filter(Boolean);
  const lines = [head, ...meta, ''];
  let log = '', logTitle = '';
  for (const job of jobs) {
    if (jobs.length > 1) lines.push(`<b>${esc(job.name)}</b>: ${esc(job.conclusion ?? job.status)}`);
    const steps = (job.steps ?? []).filter((s) => !BORING.test(s.name));
    for (const s of steps) lines.push(`${STEP_ICON[s.conclusion] ?? '·'} ${esc(s.name)}`);
    const failed = (job.steps ?? []).find((s) => s.conclusion === 'failure');
    const pick = failed ?? (ok ? [...steps].reverse().find((s) => s.conclusion === 'success') : null);
    if (!log && pick) {
      log = logs[`${job.name}/${pick.number}`] ?? logs[job.name] ?? '';
      logTitle = failed ? `Failed: ${pick.name}` : pick.name;
    }
  }
  lines.push('', `<a href="${esc(run.html_url)}">Open the run</a>`);
  let text = lines.join('\n');
  if (log) {
    const room = MAX - text.length - logTitle.length - 40;
    const body = log.length > room ? `…${log.slice(-room)}` : log;
    if (room > 200) text += `\n\n<b>${esc(logTitle)}</b>\n<pre>${esc(body)}</pre>`;
  }
  return { text, silent: ok };
}

/* ------------------------------------------------------------------ */

/**
 * fetch, tried 3 times on a network error (a runner's connection blinks now
 * and then). The error says which request (`what`) and why ("fetch failed"
 * alone says neither): the cause's code, never the address (the bot's token
 * is in Telegram's).
 */
export async function netFetch(what, url, init, { tries = 3, pause = 3_000, fetchImpl = fetch } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      return await fetchImpl(url, { ...init, signal: AbortSignal.timeout(30_000) });
    } catch (e) {
      last = e;
      if (i + 1 < tries) await new Promise((r) => setTimeout(r, pause));
    }
  }
  const cause = last?.cause?.code ?? last?.cause?.name ?? last?.name ?? '';
  throw new Error(`${what}: no answer after ${tries} tries (${[last?.message, cause].filter(Boolean).join(', ')})`);
}

async function gh(url, token) {
  const r = await netFetch(`GitHub ${new URL(url).pathname.replace(/^\/repos\/[^/]+\/[^/]+/, '')}`, url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error(`GitHub ${r.status} ${url}`);
  return r;
}

/** The run's logs: the zip has a folder per job and a file per step ("3_Build.txt"), or one file per job. */
async function stepLogs(api, runId, token, jobs) {
  const out = {};
  try {
    const zip = Buffer.from(await (await gh(`${api}/actions/runs/${runId}/logs`, token)).arrayBuffer());
    const dir = mkdtempSync(path.join(tmpdir(), 'run-logs-'));
    writeFileSync(path.join(dir, 'logs.zip'), zip);
    execFileSync('unzip', ['-q', '-o', 'logs.zip', '-d', 'x'], { cwd: dir });
    const root = path.join(dir, 'x');
    for (const name of readdirSync(root)) {
      const p = path.join(root, name);
      if (statSync(p).isDirectory()) {
        for (const f of readdirSync(p)) {
          const m = /^(\d+)_/.exec(f);
          if (m) out[`${name}/${m[1]}`] = tail(readFileSync(path.join(p, f), 'utf8'));
        }
      } else {
        // "0_build.txt": the whole job in one file
        const job = jobs.find((j) => name.replace(/^\d+_/, '').replace(/\.txt$/, '') === j.name.replace(/[/:*?"<>|]/g, ''));
        if (job) out[job.name] = tail(readFileSync(p, 'utf8'));
      }
    }
  } catch (e) {
    console.warn(`logs: ${e.message}`);
  }
  return out;
}

async function main() {
  const { TELEGRAM_BOT_TOKEN: bot, TELEGRAM_CHAT_ID: chat, GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo, RUN_ID: runId } = process.env;
  if (!bot?.trim() || !chat?.trim()) { console.log('TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID are not set: nothing sent.'); return; }
  const api = `https://api.github.com/repos/${repo}`;
  const run = await (await gh(`${api}/actions/runs/${runId}`, token)).json();
  const jobs = (await (await gh(`${api}/actions/runs/${runId}/jobs?per_page=50`, token)).json()).jobs ?? [];
  const logs = await stepLogs(api, runId, token, jobs);
  const { text, silent } = message(run, jobs, logs);
  const send = async (body) => {
    const r = await netFetch('Telegram sendMessage', `https://api.telegram.org/bot${bot.trim()}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat.trim(), disable_web_page_preview: true, disable_notification: silent, ...body }),
    });
    // the answer's text only (Telegram's description), never the bot's address
    return { ok: r.ok, status: r.status, why: r.ok ? '' : String((await r.json().catch(() => ({}))).description ?? '') };
  };
  let res = await send({ text, parse_mode: 'HTML' });
  // markup Telegram does not take: the same text, plain
  if (!res.ok && /parse entities/i.test(res.why)) res = await send({ text: plain(text) });
  if (!res.ok) throw new Error(`Telegram ${res.status}: ${res.why}`);
  console.log(`sent: ${run.name} ${run.conclusion}`);
}

/** The message without its HTML tags, for a plain-text retry. */
export const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  // as an annotation: the reason shows on the run's page without opening its log
  const secret = (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  main().catch((e) => {
    const why = String(e.message).replace(/\r?\n/g, ' ');
    console.log(`::error::${secret ? why.split(secret).join('***') : why}`);
    process.exit(1);
  });
}
