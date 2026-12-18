# Nossa História ❤️

O álbum digital do nosso relacionamento: uma cápsula do tempo para guardar fotos, datas e momentos, e abrir daqui a muitos anos.

Feito só com **HTML, CSS e JavaScript puros**. Não tem nada para instalar, nenhum serviço pago e nenhuma conta.

## O que o site faz

| Tela | O que tem |
|---|---|
| **Início ❤️** | Os nomes do casal, a foto principal em moldura de polaroide, a frase romântica (editável), as datas, o contador "Estamos juntos há X anos, X meses, X dias" com o total de dias, e uma "lembrança para hoje" sorteada do álbum. |
| **Nosso Tempo Juntos** | "Nosso amor começou em 15/01/2025", dias de amor, quanto falta para o próximo aniversário de namoro (com um anel de progresso), a data dele, quantos aniversários já foram comemorados, o próximo mêsversário e o tempo em horas, minutos e segundos, que anda ao vivo. |
| **Álbum de Fotos** | Organizado por **ano e mês**. Todos os 12 meses aparecem em todos os anos, com ou sem fotos. Anos novos surgem sozinhos quando o calendário vira. Dá para adicionar várias fotos de uma vez, escolher ano, mês, data e legenda de cada uma, editar, excluir e ver em tamanho grande, navegando com setas, teclado ou deslizando o dedo. |
| **Linha do Tempo** | Momentos especiais em ordem cronológica, com título, data, descrição e foto opcional. |
| **Configurações** | Nomes, foto do casal, datas, frase, cor principal, música de fundo, backup e dados de exemplo. |

Detalhes que ajudam no dia a dia:

- **A data da foto é sugerida sozinha.** Se a foto de celular ou câmera tiver a data em que foi tirada (EXIF), o ano, o mês e o dia já vêm preenchidos. Confira antes de salvar.
- **As fotos do celular ficam na posição certa** (a rotação é corrigida) e fotos enormes são reduzidas (lado maior de 2000 px). Assim o navegador guarda milhares delas sem pesar. Os metadados, como o local da foto, não são guardados.
- **Antes de excluir qualquer coisa, o site pergunta.**
- **Música de fundo opcional.** Escolha um arquivo do aparelho; ele nunca toca sozinho (os navegadores bloqueiam isso). Use o botão de tocar no canto da tela e o controle de volume.
- **Funciona sem nada cadastrado.** Sem fotos ou datas, o site mostra convites bonitos em vez de erros.

## Como executar no VS Code

**Jeito mais simples:** abra a pasta `nossa-historia` no VS Code e abra a pasta `public` e dê dois cliques em `index.html` (ou clique com o botão direito no arquivo, "Reveal in File Explorer", e abra no navegador). Funciona direto, sem servidor.

**Jeito recomendado:** instale a extensão **Live Server** (de Ritwick Dey) no VS Code, clique com o botão direito em `public/index.html` e escolha **Open with Live Server**. O site abre em `http://127.0.0.1:5500` e atualiza sozinho quando você mexe no código.

Outra opção, sem extensão, com o terminal do VS Code aberto na pasta:

```bash
python3 -m http.server 8000      # depois abra http://localhost:8000
# ou, se tiver Node.js:
npx serve
```

> ### ⚠️ Escolha um jeito de abrir e use sempre o mesmo
> Para o navegador, `file:///.../index.html`, `http://127.0.0.1:5500` e `http://localhost:8000` são **sites diferentes**, e cada um tem a sua própria memória. Fotos salvas em um não aparecem no outro. Se você trocar de jeito, use o **backup** (veja abaixo) para levar tudo junto.

Navegadores compatíveis: versões recentes de Chrome, Edge, Firefox e Safari (a cor do tema usa `color-mix`, que exige Chrome/Edge 111, Firefox 113 ou Safari 16.2 ou mais novos).

## Onde ficam as fotos e os dados

**Nesta primeira versão, tudo fica guardado no navegador e no aparelho em que você usa o site.** Não existe servidor nem nuvem.

- **Fotos, linha do tempo, foto principal e música:** IndexedDB (banco de dados do navegador).
- **Nomes, datas, frase e cor:** `localStorage`.

O que isso significa na prática:

- ✅ Fechar o navegador ou desligar o computador **não** apaga nada.
- ⚠️ Os dados **não aparecem em outro aparelho ou navegador**. As mesmas memórias no celular e no computador exigem o backup (abaixo) ou, no futuro, a sincronização.
- ⚠️ **Limpar os dados do navegador** (ou usar janela anônima) apaga tudo. Alguns navegadores também podem limpar dados de sites quando o aparelho fica sem espaço. Em Configurações há o botão **Proteger contra limpeza automática**.
- 💾 **Faça backups de vez em quando**, principalmente depois de adicionar muitas fotos.

### Backup: exportar e importar

Em **Configurações, Backup das memórias**:

- **Baixar backup:** gera um arquivo `nossa-historia-backup-AAAA-MM-DD.zip` com tudo: fotos, textos, datas, linha do tempo, foto do casal, música e configurações. As fotos ficam como arquivos `.jpg` comuns dentro do ZIP, então dá para abrir o backup em qualquer computador e ver as fotos mesmo sem este site. Guarde o arquivo na nuvem, em um pen drive ou no e-mail.
- **Restaurar backup:** escolha o `.zip`. O site mostra um resumo do que tem dentro e você decide:
  - **Juntar com o que já existe:** soma o backup ao que está no site. Restaurar o mesmo backup duas vezes não duplica nada.
  - **Substituir tudo:** deixa o site exatamente como estava no backup (pede uma segunda confirmação).

A restauração é **tudo ou nada**: o arquivo é conferido por inteiro (incluindo a integridade de cada foto) antes de gravar, e se algo estiver corrompido ou incompleto, nada é alterado.

### Levar as memórias para outro aparelho

1. No aparelho antigo: Configurações, **Baixar backup**.
2. Passe o `.zip` para o aparelho novo (e-mail, nuvem, cabo).
3. No novo: abra o site, Configurações, **Restaurar backup**.

Para ter as mesmas memórias **sempre atualizadas** em vários aparelhos, será preciso uma segunda etapa: hospedar o site e usar um banco de dados online com login (por exemplo Firebase ou Supabase, que têm planos gratuitos). A organização do código já separa o armazenamento (`js/database.js`), então essa troca fica concentrada em um arquivo.

## Como personalizar (sem mexer no código)

Tudo em **Configurações**:

- nome da primeira e da segunda pessoa;
- foto principal do casal;
- data em que se conheceram e data em que começaram a namorar (o contador usa a do namoro);
- frase romântica da página inicial (até 160 caracteres; vazia volta à frase padrão);
- cor principal do site (7 cores prontas ou qualquer outra; o contraste do texto se ajusta sozinho).

Se faltar alguma informação, o site continua funcionando e convida a preencher.

### Dados de exemplo

Em **Configurações, Espaço e exemplos**, o botão **Carregar exemplos** enche o site com fotos de demonstração (elas dizem "Foto de exemplo"), momentos na linha do tempo e nomes fictícios, para você ver como fica. Tudo aparece marcado como "exemplo" e **Remover exemplos** apaga só isso, sem tocar no que é de vocês. Nenhuma foto de exemplo se passa por foto real.

## Estrutura do projeto

```
nossa-historia/
├── public/                 o site (é isto que as pessoas veem)
│   ├── index.html          estrutura das telas, diálogos e ícones
│   ├── css/style.css       todo o visual
│   ├── js/                 utils, exif, zip, database (navegador OU servidor), images, ui,
│   │                       backup, gallery, timeline, music, demo, script
│   └── assets/             favicon e imagem de exemplo
├── lib/                    a API do servidor (core.js) e onde ela guarda (pasta ou Vercel Blob)
├── api/[...path].js        entrada da API na Vercel
├── server.js               servidor local (node server.js)
├── vercel.json, package.json
├── tests/unit.test.js      testes da lógica de datas, EXIF e ZIP
└── README.md
```

Os scripts são carregados na ordem do `index.html` (cada um usa os anteriores) e conversam por um único objeto, `NH`. Não há etapa de build: o que está na pasta é o que roda.

## Testes

A lógica que não pode errar (datas, aniversários, ano bissexto, EXIF e ZIP) tem testes automáticos. Com Node.js instalado:

```bash
node tests/unit.test.js
```

## Problemas comuns

- **"Não foi possível abrir esta imagem" com fotos do iPhone:** o formato HEIC não é aberto por todos os navegadores. Escolha as fotos pelo Safari no próprio iPhone (ele converte para JPG), exporte como JPG, ou ajuste o iPhone em Ajustes, Câmera, Formatos, **Mais compatível**.
- **O site abre vazio:** você provavelmente abriu por um endereço diferente do de costume (veja o aviso sobre `file://` e `localhost`) ou está em janela anônima.
- **A música não toca:** tente um arquivo MP3. No iPhone o volume é controlado pelos botões do aparelho, e o controle do site não muda o volume.
- **"O navegador ficou sem espaço":** faça um backup, libere espaço no aparelho e tente de novo.

## Limites desta versão

- Até 40 MB por foto enviada e 150 fotos por envio (dá para enviar quantos lotes quiser).
- GIFs animados viram imagem parada.
- Backups muito grandes (vários GB) podem ficar lentos ou falhar ao restaurar, porque o navegador grava tudo de uma vez para não deixar nada pela metade. Não testei backups desse tamanho. Se for o seu caso, vá fazendo backups com frequência.

---

## 🌐 Modo servidor: enviar um link para outra pessoa

Além de abrir o `public/index.html` direto (dados só no seu navegador), o projeto traz um **servidor** (`server.js`) que guarda tudo num banco no próprio servidor. Assim, **qualquer pessoa com o link vê o mesmo site**, com as suas fotos, datas e linha do tempo.

### Rodar no seu PC
1. Instale o [Node.js](https://nodejs.org) (versão 18 ou mais nova). Não precisa instalar mais nada.
2. No terminal do VS Code, na pasta do projeto: `node server.js`
3. Abra http://localhost:3000. O terminal mostra a **senha de edição**.
4. Os dados ficam na pasta `dados/` (`banco.json`, `arquivos/` e `senha.txt`). Faça cópia dessa pasta de vez em quando.

### Quem pode o quê
- **Quem tem o link só vê.**
- **Para adicionar, editar ou apagar**, o site pede a senha na primeira alteração (e lembra neste navegador).
- Para trocar a senha: apague `dados/senha.txt` e reinicie, ou rode com `SENHA=minhasenha node server.js` (no Windows PowerShell: `$env:SENHA="minhasenha"; node server.js`).

### Fazer o link funcionar para outra pessoa
O `localhost` só existe no seu PC. Há dois caminhos:
- **Temporário (PC ligado):** com o servidor rodando, use um túnel gratuito, como `cloudflared tunnel --url http://localhost:3000` (Cloudflare) ou ngrok. Ele gera um link público enquanto o PC e o túnel estiverem abertos.
- **Sempre no ar:** hospede o projeto num serviço que rode Node (Render, Railway, Fly.io etc.). Comando de início: `node server.js`. **Importante:** configure um **disco persistente** apontando para a pasta de dados (variável `DATA_DIR`, por exemplo `DATA_DIR=/dados`) e defina `SENHA`. Sem disco persistente, serviços gratuitos apagam as fotos a cada reinício. Planos gratuitos mudam com frequência; confira as regras atuais do serviço escolhido.

Dica: use HTTPS no link público (os serviços acima já fornecem).

### Observações
- Se o servidor não estiver no ar, o site cai no modo antigo (dados no navegador), por isso confira que o endereço é o do servidor.
- Os dados do modo servidor e os do modo navegador são separados. Para levar o que já tem no navegador para o servidor: faça um **backup** (Configurações) no modo antigo e **importe** no site rodando pelo servidor.
- O servidor limita tentativas de senha erradas e só entrega os arquivos do site (nunca `dados/` nem `server.js`).
- Testado com Chromium; não testado em hospedagem real nem com muitos acessos simultâneos (pensado para um casal e poucos visitantes).


---

## ▲ Publicar no GitHub e na Vercel (link fixo, sempre no ar)

O projeto já está preparado: a pasta `public/` é o site e `api/` é o servidor da Vercel. As fotos e dados ficam no **Vercel Blob** (armazenamento da própria Vercel), então não se perdem quando o site reinicia.

### 1. Subir para o GitHub
1. Crie uma conta em github.com e um repositório novo (pode ser **privado**), sem README.
2. Na pasta do projeto, no terminal (precisa do [Git](https://git-scm.com) instalado):
   ```
   git init
   git add .
   git commit -m "Nossa História"
   git branch -M main
   git remote add origin https://github.com/SEU-USUARIO/SEU-REPOSITORIO.git
   git push -u origin main
   ```
   A pasta `dados/` (do modo local) não sobe, porque está no `.gitignore`. Nunca coloque fotos ou senhas no repositório.

### 2. Importar na Vercel
1. Em vercel.com, entre com a conta do GitHub e clique em **Add New → Project**.
2. Escolha o repositório. Em *Framework Preset* deixe **Other**. Não precisa mudar mais nada (o `vercel.json` já define a pasta `public`). Clique em **Deploy**.

### 3. Criar o armazenamento e a senha
1. No projeto da Vercel, abra a aba **Storage** → **Create** → **Blob** e crie um store **Private**. Conecte-o a este projeto (isso cria a variável `BLOB_READ_WRITE_TOKEN` sozinha).
2. Em **Settings → Environment Variables**, crie `SENHA` com a senha de edição que você quiser.
3. Vá em **Deployments** e faça **Redeploy** para as variáveis valerem.
4. Abra o endereço do projeto (`https://seu-projeto.vercel.app`) e envie esse link. Para editar, o site pede a senha na primeira alteração.

### Limites na Vercel
- Cada arquivo enviado pode ter **até ~4 MB**. Fotos ficam bem abaixo disso (o site as reduz). **Músicas grandes não cabem**: use um MP3 pequeno ou deixe sem música.
- Se duas pessoas salvarem no mesmo instante, uma alteração pode sobrescrever a outra (raro para um casal).
- O Blob e a Vercel têm limites gratuitos que mudam com o tempo; confira o plano atual.
- Esta versão foi testada com uma simulação do Blob (o armazenamento real da Vercel não pôde ser testado). Se algo falhar no primeiro deploy, veja **Deployments → Functions/Logs** na Vercel e me envie a mensagem.
