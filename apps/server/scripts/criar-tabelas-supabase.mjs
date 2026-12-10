#!/usr/bin/env node
/**
 * Cria (ou atualiza) as tabelas do projeto na Supabase a partir deste computador, do mesmo
 * jeito que o servidor das aulas faz ao ligar (prisma migrate deploy). Pode rodar de novo
 * quantas vezes quiser: o que já existe fica como está.
 *
 * Uso, na pasta do projeto:  npm run supabase:tabelas
 *
 * Pede a connection string do Session pooler (pode colar como a Supabase mostra, com
 * [YOUR-PASSWORD]) e depois a senha do banco. Nada aparece na tela e nada fica gravado.
 */
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLACEHOLDER = '[YOUR-PASSWORD]';

/**
 * Limpa o que vem junto ao colar: marcas de colagem do terminal, aspas, quebras de linha
 * e "DATABASE_URL=" (aba de ORMs do painel). Devolve só o endereço postgresql://.
 */
export function cleanPasted(text) {
  const plain = String(text ?? '')
    .replace(/\x1b\[20[01]~/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim();
  const found = plain.match(/postgres(?:ql)?:\/\/[^\s"'`]+/);
  return found ? found[0] : plain.replace(/^["'`]+|["'`]+$/g, '');
}

/**
 * Separa o endereço em partes sem depender de a senha estar codificada: a senha pode ter
 * @, #, /, ? ou qualquer outro símbolo. O último @ separa a senha do endereço do banco.
 */
export function splitConnection(value) {
  const m = /^(postgres(?:ql)?:\/\/)([^:@/\s]+)(?::(.*))?@([^@/?#\s]+)(\/\S*)?$/.exec(value);
  if (!m) return null;
  let password = m[3] ?? '';
  // Senha já codificada (como %40 no lugar de @): volta ao texto original.
  if (/%[0-9A-Fa-f]{2}/.test(password) && /^[A-Za-z0-9%._~-]*$/.test(password)) {
    try {
      password = decodeURIComponent(password);
    } catch {
      /* fica como veio */
    }
  }
  return { scheme: m[1], user: m[2], password, host: m[4], rest: m[5] ?? '' };
}

const join_ = (p, password) => `${p.scheme}${p.user}:${encodeURIComponent(password)}@${p.host}${p.rest}`;

/** Falta a senha: veio com [YOUR-PASSWORD] ou sem senha nenhuma. */
export function needsPassword(value) {
  const parts = splitConnection(value);
  return !!parts && (parts.password === '' || parts.password === PLACEHOLDER);
}

/** Põe a senha no endereço (trocando a que estiver lá), codificando qualquer símbolo. */
export function withPassword(value, password) {
  const parts = splitConnection(value);
  return parts ? join_(parts, password) : value;
}

/** Codifica uma senha com símbolos que veio dentro do texto colado. */
export function normalized(value) {
  const parts = splitConnection(value);
  if (!parts || parts.password === '' || parts.password === PLACEHOLDER) return value;
  return join_(parts, parts.password);
}

/**
 * Mais tempo para conectar (o padrão do Prisma é 5 s). Um projeto parado há um tempo pode
 * demorar a acordar, e o Prisma mostraria "Can't reach database server".
 */
export function withConnectTimeout(value) {
  if (/[?&]connect_timeout=/.test(value)) return value;
  return `${value}${value.includes('?') ? '&' : '?'}connect_timeout=30`;
}

/** Endereço para mostrar na tela, com a senha escondida. Nunca mostra a senha. */
export function masked(value) {
  const parts = splitConnection(value);
  if (!parts) return '(endereço ilegível)';
  return `${parts.scheme}${parts.user}:****@${parts.host}${parts.rest.split('?')[0]}`;
}

/** Mesmas regras do instalador do servidor (deploy/install.sh). */
export function connectionProblem(value) {
  if (!/^postgres(ql)?:\/\//.test(value)) return 'precisa começar com postgresql://';
  if (value.includes(PLACEHOLDER)) return 'troque [YOUR-PASSWORD] pela senha do banco';
  let url;
  try {
    url = new URL(value);
  } catch {
    return 'não deu para ler o endereço. Cole de novo exatamente como aparece no painel, com [YOUR-PASSWORD], e digite a senha quando o comando pedir';
  }
  if (/^db\..+\.supabase\.co$/.test(url.hostname)) {
    return 'essa é a conexão direta. Use a do "Session pooler" (botão Connect, no topo do painel da Supabase)';
  }
  if (url.port === '6543') return 'essa é a do "Transaction pooler" (porta 6543). Use a do "Session pooler" (porta 5432)';
  if (!url.password) return 'falta a senha do banco na connection string';
  return null;
}

/** Perguntas sem mostrar o que é digitado ou colado. */
function hiddenPrompt() {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
  let muted = false;
  rl._writeToOutput = (text) => {
    if (!muted) rl.output.write(text);
    else if (text.includes('\n') || text.includes('\r')) rl.output.write('\n');
  };
  rl.on('SIGINT', () => {
    rl.output.write('\nCancelado.\n');
    process.exit(130);
  });
  return {
    ask(question) {
      return new Promise((resolve) => {
        muted = false;
        rl.question(question, resolve);
        muted = true;
      });
    },
    close: () => rl.close(),
  };
}

function fail(message) {
  console.error(`\n${message}`);
  process.exit(1);
}

async function main() {
  console.log('Criar as tabelas do Novera Aulas na Supabase\n');
  console.log('1. No painel da Supabase, clique em Connect (no topo) e escolha "Session pooler".');
  console.log('2. Copie a connection string como está, com [YOUR-PASSWORD], e cole aqui.');
  console.log('   Para colar: botão direito do mouse ou Ctrl+V. O texto não aparece na tela.');
  console.log('3. Aperte Enter. Depois o comando pede a senha do banco.\n');

  const prompt = hiddenPrompt();
  let value = '';
  for (let attempt = 0; attempt < 3 && !value; attempt++) {
    value = cleanPasted(await prompt.ask('Connection string: '));
    if (!value) console.log('Nada chegou. Cole com o botão direito do mouse (ou Ctrl+V) e aperte Enter.\n');
  }
  if (!value) fail('Nenhuma connection string foi colada. Rode o comando de novo.');
  if (!/^postgres(ql)?:\/\//.test(value)) {
    prompt.close();
    fail(
      `O que chegou (${value.length} caracteres) não é a connection string: ela começa com postgresql://.\n` +
        'Se você colou só a senha, rode de novo e cole primeiro o endereço inteiro; a senha é pedida depois.',
    );
  }

  // Sempre pede a senha: um texto colado de antes pode trazer uma senha antiga dentro.
  value = normalized(value);
  const hasPassword = !needsPassword(value);
  if (hasPassword) console.log('O texto colado já tem uma senha. Digite a senha atual do banco para garantir.');
  const password = (await prompt.ask(hasPassword ? 'Senha do banco (Enter = usar a do texto colado): ' : 'Senha do banco: ')).replace(/[\r\n]/g, '');
  prompt.close();
  if (password) value = withPassword(value, password);
  else if (!hasPassword) fail('Faltou a senha do banco. Rode o comando de novo.');

  const problem = connectionProblem(value);
  if (problem) fail(`Não foi possível usar essa connection string: ${problem}.`);
  value = withConnectTimeout(value);
  console.log(`\nConectando em ${masked(value)} ...\n`);

  const result = spawnSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: serverDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, DATABASE_URL: value, CHECKPOINT_DISABLE: '1', PRISMA_HIDE_UPDATE_MESSAGE: '1' },
  });
  if (result.status !== 0) {
    fail(
      'As tabelas não foram criadas. O mais comum é a senha do banco estar errada:\n' +
        '- Esqueceu a senha? Na Supabase, clique em Connect (no topo) > Reset database password.\n' +
        '- Depois de 2 senhas erradas, a Supabase bloqueia o seu IP por uns 30 minutos ("Can\'t reach database server").\n' +
        '  Desbloqueie em Database > Settings > Banned IPs > Unban IP, ou espere e rode de novo.\n' +
        '- Confira também se o projeto não está pausado.',
    );
  }
  console.log('\nPronto. As tabelas estão na Supabase (Table Editor > eventos_e_comunicados).');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    await main();
  } catch {
    // Não mostra o erro: ele pode conter a connection string, com a senha.
    console.error('\nAlgo deu errado ao ler a connection string. Copie de novo do painel (com [YOUR-PASSWORD]) e rode outra vez.');
    process.exit(1);
  }
}
