import { buscarProdutosOperacional } from '../controllers/operacional.controller'

export function operacionalRoutes(fastify) {
    // Pública — o app operacional (checklist e rupturas) não tem login. Devolve só código e nome.
    fastify.get('/operacional/produtos', buscarProdutosOperacional)
}
