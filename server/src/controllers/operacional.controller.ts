import type { FastifyRequest, FastifyReply } from 'fastify'
import { connCiss } from '../database/ciss.database'
import { loadQuery } from '../services/query.service'

interface Produto {
    codigo: number
    nome: string
    chave: string
}

// A lista fica na memória por 5 minutos, para o CISS não ser consultado a cada busca.
const VALIDADE_MS = 5 * 60 * 1000
let catalogo: Promise<Produto[]> | null = null
let carregadoEm = 0

const decoder = new TextDecoder('windows-1252')
const texto = (hex: string | null) => decoder.decode(Buffer.from(hex ?? '', 'hex'))

// Sem acentos e em maiúsculas, para "acucar" encontrar "AÇUCAR".
const normalizar = (valor: string) => valor.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim()

async function carregarCatalogo(): Promise<Produto[]> {
    const conn = await connCiss()
    try {
        const linhas: { CODIGO: number; NOME: string; VARIACAO: string | null }[] =
            await conn.query(loadQuery('produto', 'catalogo_operacional.sql'))

        return linhas.map((l) => {
            const nome = `${texto(l.NOME)} ${texto(l.VARIACAO)}`.replace(/\s+/g, ' ').trim()
            return { codigo: l.CODIGO, nome, chave: normalizar(`${l.CODIGO} - ${nome}`) }
        })
    } finally {
        await conn.close()
    }
}

function obterCatalogo() {
    if (!catalogo || Date.now() - carregadoEm > VALIDADE_MS) {
        carregadoEm = Date.now()
        catalogo = carregarCatalogo().catch((erro) => {
            catalogo = null // tenta de novo na próxima busca
            throw erro
        })
    }
    return catalogo
}

export async function buscarProdutosOperacional(req: FastifyRequest, res: FastifyReply) {
    // O app operacional roda em outro endereço e não tem login, então qualquer origem pode ler.
    res.header('Access-Control-Allow-Origin', '*')

    const { q } = req.query as { q?: string }
    const busca = normalizar(String(q ?? '')).slice(0, 100)
    if (busca.length < 2) return res.send([])

    // Todas as palavras precisam aparecer, em qualquer ordem.
    // Quem começa com o que foi digitado (o código exato, por exemplo) vem primeiro.
    const palavras = busca.split(/\s+/)
    const achados = (await obterCatalogo())
        .filter((p) => palavras.every((palavra) => p.chave.includes(palavra)))
        .sort((a, b) => Number(b.chave.startsWith(busca)) - Number(a.chave.startsWith(busca)))
        .slice(0, 30)

    return res.send(achados.map(({ codigo, nome }) => ({ codigo, nome })))
}
