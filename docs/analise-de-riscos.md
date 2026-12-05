# Análise de riscos e post-mortem

Relatório exigido na Fase 3. Reúne os incidentes que de fato ocorreram no
projeto, os riscos conhecidos que permanecem e o que foi feito para reduzi-los.

## Incidentes ocorridos

### 1. Deploy em homologação falhou por incompatibilidade de tag

**Quando:** 03/11/2026, durante a Fase 2.

**Sintoma:** o job de publicação concluiu com sucesso e o de homologação
falhou sete segundos depois:

```
Implantando a imagem ghcr.io/henrique-gg/taskflow:0.2.0
api Error manifest unknown
```

**Causa:** o `docker/metadata-action` estava sem a lista explícita de tags e
usava a referência literal do Git. A imagem foi publicada como `v0.2.0`, com o
prefixo, enquanto o deploy procurava `0.2.0`. A mesma causa já havia derrubado
o deploy no push para a `main`, onde a imagem saiu como `main` e o job
procurava `latest`.

**Detecção:** pelo próprio pipeline, antes de qualquer ambiente real.

**Correção:** PR #4, declarando as tags com `type=semver`, que normaliza
`v0.2.0` para `0.2.0`.

**Por que não foi pior:** o ambiente de homologação consome a imagem publicada
no registry em vez de construir a partir do código. Essa escolha fez a
incompatibilidade aparecer no pipeline. Se o deploy construísse do código,
tudo teria passado e o erro só apareceria quando alguém tentasse usar a imagem.

### 2. Atualização de segurança quebrou a verificação de tipos

**Quando:** 03/11/2026, durante a Fase 2.

**Sintoma:** a correção de vulnerabilidades elevou o Zod de 3 para 4. O
`npm audit` passou a ficar verde, mas o `typecheck` quebrou e as mensagens de
erro em português foram substituídas pelo texto padrão em inglês.

**Causa:** o Zod 4 removeu a opção `required_error`, unificada em `error`.
Uma atualização de major version entrou junto com uma correção de segurança.

**Detecção:** pelo check de tipos do pipeline, no Pull Request.

**Correção:** migração do schema para a API nova, no mesmo PR da atualização.

**Lição:** correção de segurança que atravessa major version não é só trocar o
número da versão. Os testes não pegaram sozinhos porque verificavam apenas que
_existia_ um erro, não qual mensagem — uma lacuna de cobertura que o teste de
tipos cobriu por acaso.

### 3. Alarme falso sobre o formato das métricas

**Quando:** 05/12/2026, durante a Fase 3.

**Sintoma:** o endpoint `/metrics` expunha `Nan` (e não `NaN`) para o lag do
event loop antes da primeira coleta. A suspeita inicial foi de que o Prometheus
rejeitaria o scrape inteiro.

**Verificação:** o parser do Prometheus usa `ParseFloat` do Go, que aceita
`nan` sem diferenciar maiúsculas. O comportamento existe no cliente há anos,
em uso amplo, sem quebrar coleta.

**Resultado:** nenhuma mudança necessária. Ficou um teste de regressão que
valida que todo valor exposto é interpretável pelo Prometheus.

**Lição:** vale separar "parece errado" de "está errado". O diagnóstico custou
menos que a mudança desnecessária que ele quase provocou.

## Riscos conhecidos

| Risco                                  | Impacto | Probabilidade   | Mitigação                                                                      |
| -------------------------------------- | ------- | --------------- | ------------------------------------------------------------------------------ |
| Aplicação sem autenticação             | Alto    | Alta se exposta | Só roda em ambiente local e de homologação simulado; não há deploy público     |
| Deploy de homologação é efêmero        | Médio   | Certa           | É simulação, declarada como tal; o artefato validado é a imagem publicada      |
| Vulnerabilidade sem correção publicada | Médio   | Média           | `ignore-unfixed` não trava a entrega, mas o item segue visível na aba Security |
| Dependência transitiva vulnerável      | Médio   | Alta            | Resolvido com `overrides` no `package.json`; varredura semanal detecta novas   |
| Retenção de métricas de 7 dias         | Baixo   | Certa           | Suficiente para o escopo; análise histórica exigiria armazenamento externo     |
| Perda do histórico do Grafana          | Baixo   | Média           | Dashboard versionado em arquivo; recriado idêntico a cada subida               |
| Projeto com dois integrantes           | Médio   | Certa           | Revisão obrigatória por Code Owner; nenhum merge sem aprovação do outro        |

## Vulnerabilidade tratada na Fase 3

Durante a preparação desta fase, a auditoria apontou uma falha **crítica** em
`cross-spawn` (injeção de comando no Windows, GHSA-ghv9-86vm-4v8m), que chegava
transitivamente pelo ESLint. A versão instalada, 7.0.6, estava dentro da faixa
vulnerável; a correção saiu na 7.1.1.

Como a dependência é indireta, não bastava atualizar o que está declarado. A
solução foi um `overrides` no `package.json` forçando `^7.1.2`. O resultado
zerou também as doze vulnerabilidades moderadas que vinham pelo mesmo caminho.

É o tipo de problema que a varredura periódica existe para encontrar: o código
do projeto não mudou entre novembro e dezembro, mas o risco mudou.

## O que a observabilidade cobre e o que não cobre

**Cobre:** latência por percentil, taxa de erros separada entre falha do cliente
e da aplicação, tráfego por rota, consumo de CPU e memória, lag do event loop e
o estado do domínio (tarefas por situação).

**Não cobre:** rastreamento distribuído entre serviços — o sistema é um processo
só, então não há o que correlacionar; alertas automáticos, já que não existe
plantão; e métricas de negócio além da contagem de tarefas.

A ausência de alertas é consciente: alerta que ninguém atende é ruído, e o
projeto não tem quem seja notificado fora do horário de aula.
