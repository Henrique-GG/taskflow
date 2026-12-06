# Roteiro da demonstração ao vivo

A Fase 3 exige demonstrar em tempo real: **commit → testes/SAST →
build/deploy → dados no dashboard**. Este é o roteiro, com o que preparar
antes e o que fazer se algo falhar.

## Antes da apresentação

### Na véspera

```bash
docker compose up --build -d
node scripts/gerar-trafego.mjs --rps 6
```

Deixe rodando por alguns minutos e confirme que o dashboard em
http://localhost:3001 mostra dados nos nove painéis. Um gráfico vazio no dia
não dá tempo de investigar.

**Grave um vídeo do fluxo completo funcionando.** Se o Wi-Fi da sala cair ou o
GitHub Actions ficar lento, a gravação salva a nota. Leva quinze minutos e é o
seguro mais barato do projeto.

### Trinta minutos antes

1. `docker compose up -d` e confirmar os quatro serviços de pé
2. Iniciar o gerador de tráfego e **deixar rodando durante toda a
   apresentação** — os gráficos precisam estar se movendo
3. Abrir as abas na ordem: Grafana, repositório, Actions, aba Security
4. Preparar a alteração de código que será commitada ao vivo, mas **não
   commitar ainda**

### Alteração sugerida para a demo

Algo pequeno, visível e que não quebre nada. Por exemplo, acrescentar um
contador ao endpoint de resumo ou mudar um texto da interface. O objetivo é
acionar o pipeline, não impressionar com o código.

## A demonstração

### 1. Começar pelo resultado (1 min)

Abra o Grafana primeiro, com os gráficos se movendo. Mostre os quatro
indicadores: tráfego, taxa de erros, latência p95 e consumo de recursos.

> "Esta é a aplicação rodando agora. O Prometheus raspa as métricas a cada
> quinze segundos e o Grafana consulta o Prometheus."

Começar pelo dashboard dá contexto para tudo que vem depois.

### 2. O commit (2 min)

```bash
git switch -c feat/demo-a3
# fazer a alteração
git commit -am "feat: <descricao>"
git push -u origin feat/demo-a3
```

Abra o Pull Request e mostre os checks disparando.

### 3. Testes e SAST (3 min)

Enquanto o pipeline roda, abra a aba **Actions** e mostre os jobs em paralelo:
qualidade, testes, auditoria e os três de segurança.

Aproveite o tempo de espera para abrir a aba **Security** e mostrar os
resultados do CodeQL e do Trivy já publicados.

> "São três frentes: o CodeQL analisa o código que escrevemos, o Trivy varre as
> dependências, e um terceiro escaneia a imagem — porque uma falha no sistema
> operacional da imagem não aparece no package-lock, mas chega em produção
> igual."

### 4. Build e deploy (3 min)

Com os checks verdes, aprove e faça o merge. Mostre o workflow de publicação
rodando e a imagem aparecendo em **Packages**.

Para fechar o ciclo no ambiente local:

```bash
docker compose pull api
docker compose up -d api
```

> "O que acabou de subir aqui é a imagem que o pipeline publicou, não um build
> local. É o mesmo artefato."

### 5. De volta ao dashboard (2 min)

Volte ao Grafana. O gerador de tráfego continua rodando, então os gráficos
seguem vivos com a versão nova.

Mostre o painel de **tarefas por situação**:

> "Essa é uma métrica de domínio, não de infraestrutura. Mostra o estado do
> produto, não só da máquina."

### 6. Rollback, se houver tempo (2 min)

**Actions → Rollback → Run workflow**, informando a versão anterior. Leva menos
de um minuto e o resumo mostra qual imagem ficou no ar e em quanto tempo.

> "Treze segundos, porque não reconstrói nada: aponta para uma imagem que já
> foi construída e validada antes."

## Se algo falhar

| Problema                  | O que fazer                                                                                                                  |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Pipeline lento ou travado | Mostrar uma execução anterior em Actions, já concluída                                                                       |
| Dashboard sem dados       | Conferir se o gerador de tráfego está rodando; `docker compose ps`                                                           |
| Grafana não abre          | `docker compose restart grafana` e aguardar 20 segundos                                                                      |
| Internet caiu             | Passar para o vídeo gravado                                                                                                  |
| Checks reprovaram ao vivo | **Não é problema, é demonstração.** Mostrar o log, explicar a causa e dizer que é exatamente para isso que o pipeline existe |

A última linha merece atenção: um pipeline que reprova na frente da turma
demonstra melhor que um que passa. O projeto já tem dois incidentes reais
documentados em `analise-de-riscos.md` — se faltar assunto, eles rendem mais
que um fluxo sem percalço.

## Divisão da fala

| Trecho                      | Quem                          |
| --------------------------- | ----------------------------- |
| Dashboard e observabilidade | Quem cuidou da instrumentação |
| Commit, testes e SAST       | Qualidade                     |
| Build, deploy e rollback    | Operações / Infraestrutura    |

Combinem antes quem fala o quê. Dois apresentadores disputando a mesma tela
custa mais nota que um silêncio curto.
