# ---------- Estagio 1: build ----------
# Compila o TypeScript e copia as migrations para dist/.
FROM node:20-alpine AS builder

WORKDIR /app

# Copia so os manifestos primeiro: enquanto eles nao mudarem, o Docker
# reaproveita a camada de instalacao em cache e o build fica mais rapido.
COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---------- Estagio 2: producao ----------
# Imagem final: so o que a aplicacao precisa para rodar.
# Sem TypeScript, sem devDependencies, sem codigo-fonte.
FROM node:20-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production

# Aplica as correcoes de seguranca do Alpine publicadas depois que a
# imagem base foi gerada. Sem isso, a imagem herda falhas ja corrigidas.
RUN apk upgrade --no-cache

COPY package*.json ./
# Depois de instalar as dependencias, remove os gerenciadores de pacote:
# a aplicacao roda so com o node. O npm embutido na imagem base traz
# dependencias proprias (como o tar) que acumulam vulnerabilidades e nao
# tem nenhuma funcao em producao.
RUN npm ci --omit=dev && npm cache clean --force \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
     /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
     /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-*

# dist/ ja contem as migrations (.sql), copiadas pelo scripts/copy-assets.mjs
COPY --from=builder /app/dist ./dist
# A interface web e servida como arquivo estatico a partir de /app/public.
COPY public ./public

# Roda como usuario sem privilegios, nunca como root.
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/index.js"]
