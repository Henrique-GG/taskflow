/**
 * Prefixo da rota, gravado quando a requisicao entra no router de /api.
 *
 * E necessario porque o Express restaura req.baseUrl ao sair do router:
 * uma resposta enviada pelo tratador de erros ja nao sabe mais de onde veio.
 */
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      prefixoDaRota?: string;
    }
  }
}

export {};
