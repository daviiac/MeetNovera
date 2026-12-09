#!/usr/bin/env node
/**
 * Cria (ou atualiza) as tabelas do projeto na Supabase a partir deste computador, do mesmo
 * jeito que o servidor das aulas faz ao ligar (prisma migrate deploy). Pode rodar de novo
 * quantas vezes quiser: o que já existe fica como está.
 *
 * Uso, na pasta do projeto:  npm run supabase:tabelas
 *
 * A connection string (com a senha do banco) é pedida na hora, não aparece na tela e não
 * fica gravada em nenhum arquivo.
 */
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDir = join(dirname(fileURLToPath(import.meta.url)), '..');

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
    let muted = false;
    rl._writeToOutput = (text) => {
      if (!muted) rl.output.write(text);
      else if (text.includes('\n') || text.includes('\r')) rl.output.write('\n');
    };
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
    muted = true;
  });
}

/** Mesmas regras do instalador do servidor (deploy/install.sh). */
export function connectionProblem(value) {
  if (!/^postgres(ql)?:\/\//.test(value)) return 'precisa começar com postgresql://';
  if (value.includes('[YOUR-PASSWORD]')) return 'troque [YOUR-PASSWORD] pela senha do banco';
  let url;
  try {
    url = new URL(value);
  } catch {
    return 'não deu para ler o endereço. Se a senha tiver símbolos, troque por uma só com letras e números (guia 06)';
  }
  if (/^db\..+\.supabase\.co$/.test(url.hostname)) {
    return 'essa é a conexão direta. Use a do "Session pooler" (botão Connect, no topo do painel da Supabase)';
  }
  if (url.port === '6543') return 'essa é a do "Transaction pooler" (porta 6543). Use a do "Session pooler" (porta 5432)';
  if (!url.password) return 'falta a senha do banco na connection string';
  return null;
}

async function main() {
  console.log('Criar as tabelas do Novera Aulas na Supabase\n');
  console.log('Cole a connection string do Session pooler (Supabase > Connect), já com a senha,');
  console.log('e aperte Enter. Ela não aparece na tela enquanto você cola.\n');

  const value = await askHidden('Connection string: ');
  const problem = connectionProblem(value);
  if (problem) {
    console.error(`\nNão foi possível usar essa connection string: ${problem}.`);
    process.exit(1);
  }
  const url = new URL(value);
  console.log(`\nConectando em ${url.hostname}:${url.port || 5432} como ${decodeURIComponent(url.username)}...\n`);

  const result = spawnSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: serverDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, DATABASE_URL: value, CHECKPOINT_DISABLE: '1', PRISMA_HIDE_UPDATE_MESSAGE: '1' },
  });
  if (result.status !== 0) {
    console.error('\nAs tabelas não foram criadas. Confira a senha e se o projeto da Supabase está ativo (não pausado).');
    process.exit(result.status ?? 1);
  }
  console.log('\nPronto. As tabelas estão na Supabase (Table Editor > eventos_e_comunicados).');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
