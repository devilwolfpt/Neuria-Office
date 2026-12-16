# Neuria Office

Repositório dos editores web da Neuria:

- `docs/` — editor de documentos
- `sheets/` — editor de folhas de cálculo
- `slides/` — editor de apresentações
- `workspace/` — espaço de trabalho Office

Cada aplicação tem o seu próprio `package.json` e pode ser executada
independentemente.

## Assistente Copilot

Os editores usam o Copilot online do Area Way por predefinição, sem descarregar
um modelo nem iniciar a ponte local. O texto pedido e o contexto do documento
enviado ao assistente são processados pelo serviço do Bing através do endpoint
público do Area Way. Esta integração usa um fluxo não oficial e pode estar
sujeita a alterações, indisponibilidade ou limites impostos pelo fornecedor.

Os modelos locais e ficheiros GGUF continuam disponíveis em «Outros modelos»;
essa opção pode exigir a ponte local e a instalação de um motor/modelo.

## Desenvolvimento

Exemplo para iniciar o editor de documentos:

```powershell
cd docs
npm install
npm run dev
```

Para criar uma build de produção, executa `npm run build` na pasta da aplicação.
O resultado é escrito em `dist/`; dependências e builds geradas não são
guardadas neste repositório.

Repete os mesmos comandos nas pastas `sheets`, `slides` ou `workspace`.

O script opcional `_build-all.mjs` regenera os editores a partir do projeto
`officify-continuado` e, para isso, precisa dessa fonte externa disponível.
