# GILLATI — Voxel Tag

Jogo multiplayer 3D em primeira pessoa com locomoção por impulso dos braços, salas, lobby, votação e quatro modos de jogo.

## Executar localmente

Requer Node.js 18 ou superior.

```bash
npm install
npm start
``

Abre http://localhost:3000.

## Deploy no Render

1. Cria um **Web Service** e liga-o ao repositório `1234gabiy-sketch/gillati`.
2. Runtime: **Node**.
3. Build Command: `npm install`.
4. Start Command: `npm start`.
5. Deploy. O Render fornece automaticamente a variável `PORT`.

### Variáveis de ambiente

- `PORT`: atribuída automaticamente pelo Render; não é necessário defini-la manualmente.
- `ALLOWED_ORIGIN`: opcional. Define a origem permitida para Socket.IO, por exemplo `https://o-teu-jogo.onrender.com`. Se omitida, o servidor aceita a origem apresentada pelo cliente.

O endpoint `/health` permite verificar o serviço.

## Ficheiros

- `server.js`: Express, Socket.IO, salas, lobby, votação, papéis e validação das tentativas de tag.
- `index.html`: menus, HUD, interface mobile e import map de Three.js.
- `client.js`: renderização Three.js, controlos PC/mobile e sincronização.
- `physics.js`: simulação Cannon-es e locomoção baseada em contacto dos braços.
- `package.json`: dependências e comando de arranque do Render.

## Controlos

**PC:** WASD move o braço esquerdo; Q/E ajustam a altura; setas movem o braço direito; Ctrl/Enter elevam-no; rato controla a câmara; Espaço agarra.

**Mobile:** dois joysticks, botões de altura e GRAB; arrasta o ecrã para rodar a câmara.

## Estado atual e limitações técnicas

- O login atual é um perfil de convidado com nome e cosméticos guardados no LocalStorage. Não cria contas com palavra-passe nem sincroniza inventário entre dispositivos.
- As posições e a física são calculadas no cliente e retransmitidas pelo servidor; não é uma simulação física totalmente autoritativa/anti-cheat.
- As salas e partidas vivem em memória. Reiniciar o serviço elimina as salas ativas.
- A tentativa de tag é validada pelo servidor com distância, papel, modo e estado da ronda. A animação de puxar e as hitboxes ainda são uma implementação inicial.
- Three.js, Cannon-es e NippleJS são carregados por CDN, pelo que o browser precisa de acesso à Internet.

Este repositório contém uma primeira versão jogável para testar e iterar; não deve ser tratado como um serviço competitivo pronto para produção.
