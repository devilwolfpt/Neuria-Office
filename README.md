# Neuria Office

Repositório dos editores web da Neuria:

- `docs/` — editor de documentos
- `sheets/` — editor de folhas de cálculo
- `slides/` — editor de apresentações
- `workspace/` — espaço de trabalho Office

Cada aplicação tem o seu próprio `package.json` e pode ser executada
independentemente.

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
