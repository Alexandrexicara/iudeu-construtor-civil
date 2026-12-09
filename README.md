# Ildeu Construtor Civil

Site público e painel privado do profissional, com API Node.js/Express e PostgreSQL no Neon.

## Páginas
- `/`: apresentação, serviços, galeria de fotos/vídeos e solicitação de orçamento.
- `/admin-login.html`: entrada privada do profissional (não aparece no menu público).
- `/painel.html`: cadastro de serviços, preços por m²/metro linear/serviço, prazo, tipo de execução, publicação e exclusão de fotos/vídeos, contatos e mensagens.

## Variáveis obrigatórias no Render
- `DATABASE_URL`: connection string PostgreSQL do Neon (com sslmode=require).
- `JWT_SECRET`: chave longa e aleatória.
- `ADMIN_EMAIL`: e-mail de acesso do profissional.
- `ADMIN_PASSWORD`: senha inicial do profissional.

O servidor cria as tabelas automaticamente na inicialização. O usuário administrador inicial é criado a partir de ADMIN_EMAIL/ADMIN_PASSWORD se ainda não existir.

## Desenvolvimento
```bash
npm install
# configure as variáveis do .env (não envie .env ao GitHub)
npm start
```

Arquivos de mídia são gravados como BYTEA no PostgreSQL, evitando depender do disco efêmero do Render. O limite de upload é 40 MB por arquivo. Para grandes volumes de vídeo, recomenda-se depois migrar para armazenamento de objetos.
