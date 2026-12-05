/**
 * Gera trafego continuo contra a API para que o dashboard tenha o que exibir.
 *
 *   node scripts/gerar-trafego.mjs
 *   node scripts/gerar-trafego.mjs --url http://localhost:3000 --rps 8 --duracao 300
 *
 * Mistura requisicoes bem-sucedidas com erros de proposito: um dashboard
 * so com 200 nao mostra se o painel de taxa de erros funciona.
 */

const args = process.argv.slice(2);
function opcao(nome, padrao) {
  const i = args.indexOf(`--${nome}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : padrao;
}

const URL_BASE = opcao('url', 'http://localhost:3000');
const RPS = Number(opcao('rps', '6'));
const DURACAO = Number(opcao('duracao', '0')); // 0 = ate interromper

const MATERIAS = ['Integracao DevOps', 'Ai Es Da', 'An Pr Si', 'De We', 'Bo III'];
const PRIORIDADES = ['baixa', 'media', 'alta', 'urgente'];
const criadas = [];

const sorteio = (lista) => lista[Math.floor(Math.random() * lista.length)];

function dataFutura() {
  const d = new Date();
  d.setDate(d.getDate() + Math.floor(Math.random() * 30) - 5); // algumas no passado
  return d.toISOString().slice(0, 10);
}

async function chamar(caminho, opcoes = {}) {
  try {
    const resposta = await fetch(`${URL_BASE}${caminho}`, {
      headers: { 'Content-Type': 'application/json' },
      ...opcoes,
    });
    contagem[resposta.status] = (contagem[resposta.status] ?? 0) + 1;
    return resposta;
  } catch {
    contagem.erro_rede = (contagem.erro_rede ?? 0) + 1;
    return null;
  }
}

const contagem = {};

/** Cada acao tem um peso: o trafego imita um uso real, nao um sorteio uniforme. */
const acoes = [
  { peso: 30, nome: 'listar', executar: () => chamar('/api/tasks') },
  { peso: 12, nome: 'resumo', executar: () => chamar('/api/tasks/summary') },
  { peso: 10, nome: 'health', executar: () => chamar('/api/health') },
  {
    peso: 15,
    nome: 'criar',
    executar: async () => {
      const r = await chamar('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: `Tarefa ${Math.random().toString(36).slice(2, 8)}`,
          subject: sorteio(MATERIAS),
          dueDate: dataFutura(),
          priority: sorteio(PRIORIDADES),
        }),
      });
      if (r?.ok) {
        const corpo = await r.json();
        criadas.push(corpo.data.id);
        if (criadas.length > 60) criadas.shift();
      }
    },
  },
  {
    peso: 10,
    nome: 'detalhar',
    executar: () => (criadas.length ? chamar(`/api/tasks/${sorteio(criadas)}`) : chamar('/api/tasks')),
  },
  {
    peso: 8,
    nome: 'concluir',
    executar: () =>
      criadas.length
        ? chamar(`/api/tasks/${sorteio(criadas)}/complete`, { method: 'POST' })
        : chamar('/api/tasks'),
  },
  { peso: 7, nome: 'filtrar', executar: () => chamar(`/api/tasks?subject=${encodeURIComponent(sorteio(MATERIAS))}`) },
  // Erros intencionais: alimentam o painel de taxa de erros.
  { peso: 5, nome: '404', executar: () => chamar('/api/tasks/nao-existe') },
  {
    peso: 3,
    nome: '422',
    executar: () =>
      chamar('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({ title: 'ab', subject: 'x', dueDate: '2026-12-09' }),
      }),
  },
];

const pesoTotal = acoes.reduce((t, a) => t + a.peso, 0);

function sortearAcao() {
  let n = Math.random() * pesoTotal;
  for (const acao of acoes) {
    n -= acao.peso;
    if (n <= 0) return acao;
  }
  return acoes[0];
}

const inicio = Date.now();
let encerrando = false;

function resumo() {
  const segundos = ((Date.now() - inicio) / 1000).toFixed(0);
  const total = Object.values(contagem).reduce((a, b) => a + b, 0);
  console.log(`\n${total} requisicoes em ${segundos}s`);
  for (const [status, qtd] of Object.entries(contagem).sort()) {
    console.log(`  ${status}: ${qtd}`);
  }
}

process.on('SIGINT', () => {
  encerrando = true;
  resumo();
  process.exit(0);
});

console.log(`Gerando ~${RPS} req/s contra ${URL_BASE}`);
console.log(DURACAO ? `Duracao: ${DURACAO}s` : 'Ctrl+C para parar');

const intervalo = setInterval(async () => {
  if (encerrando) return;
  if (DURACAO && (Date.now() - inicio) / 1000 >= DURACAO) {
    clearInterval(intervalo);
    resumo();
    process.exit(0);
  }
  await sortearAcao().executar();
}, 1000 / RPS);
