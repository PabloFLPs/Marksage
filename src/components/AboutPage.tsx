import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Brain,
  ClipboardPaste,
  Code2,
  Cookie,
  HardDrive,
  Trash2,
  Columns2,
  Download,
  FileText,
  Gauge,
  Heading,
  ListTree,
  StickyNote,
  ImageOff,
  Lock,
  Milestone,
  Moon,
  Save,
  Scale,
  History,
  Table,
  UserRound,
  WandSparkles,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { hasDownloadedModel } from '../assist/modelEngine'
import { AppIconPicker } from './AppIconPicker'
import type { AppIconId } from '../lib/appIcons'
import { keyLabel, type KeyStyle, type KeyToken } from '../lib/keyStyle'
import { useKeyStyle } from '../hooks/useKeyStyle'
import { createContext, useContext } from 'react'
import { useI18n } from '../hooks/useI18n'
import { LANGS, type Lang } from '../lib/i18n'

const KeyStyleContext = createContext<KeyStyle>('mac')

interface AboutPageProps {
  onBack: () => void
  onOpenDocs: () => void
  onOpenModelsDocs: () => void
  /** The story page (#story): the decisions and models behind Marksage. */
  onOpenStory: () => void
  closing?: boolean
  onTrySmartAssist: () => void
  appIcon: AppIconId
  onAppIconChange: (id: AppIconId) => void
  theme: 'light' | 'dark'
  /** Delete the cached model files (and leave Rules + AI mode). */
  onRemoveModel: () => Promise<void>
  /** Wipe every Marksage key and cache in this browser, then reload. */
  onDeleteAllData: () => Promise<void>
  /** "Load images from the web" (lib/remoteImages.ts). */
  remoteImages: boolean
  onRemoteImagesChange: (on: boolean) => void
}

/** The exact source of this build (AGPL §13): its commit when the build knew it, else the repository. */
const SOURCE_COMMIT: string = import.meta.env.VITE_SOURCE_COMMIT ?? ''
const APP_VERSION: string = import.meta.env.VITE_APP_VERSION ?? ''
const CHANGELOG_URL = `https://github.com/PabloFLPs/Marksage/blob/${SOURCE_COMMIT || 'main'}/CHANGELOG.md`
const SOURCE_URL = SOURCE_COMMIT ? `https://github.com/PabloFLPs/Marksage/tree/${SOURCE_COMMIT}` : 'https://github.com/PabloFLPs/Marksage'

/** [keys, EN, PT, a browser may keep it for itself]. No ⌘N: Chrome, Edge and Opera never pass it to a page. */
const SHORTCUTS: [KeyToken[], string, string, boolean?][] = [
  [['mod', 'k'], 'Command palette — every action, Markdown formatting and recent document, searchable in English or Portuguese, typos forgiven', 'Paleta de comandos: todas as ações, a formatação de Markdown e os documentos recentes, com busca em português ou inglês, mesmo com erros de digitação'],
  [['mod', 's'], 'Export (press again to download at once)', 'Exportar (aperte novamente para baixar na hora)'],
  [['mod', 'p'], 'Print or save as PDF — the rendered document alone', 'Imprimir ou salvar como PDF: só o documento renderizado'],
  [['mod', 'o'], 'Open a file', 'Abrir um arquivo', true],
  [['mod', 'shift', 'c'], 'Copy Markdown', 'Copiar Markdown', true],
  [['mod', 'shift', 'h'], 'Recent documents', 'Documentos recentes', true],
  [['tab'], 'Accept a Smart Assist suggestion', 'Aceitar uma sugestão do Smart Assist'],
  [['esc'], 'Dismiss a suggestion', 'Ignorar uma sugestão'],
]

/** A label whose trailing arrow never wraps onto a line of its own: the last word and the arrow stay together. */
function NoOrphanArrow({ text }: { text: string }) {
  const cut = text.lastIndexOf(' ') + 1
  return (
    <span>
      {text.slice(0, cut)}
      <span className="whitespace-nowrap">
        {text.slice(cut)}
        <ArrowRight className="ml-1.5 inline h-3.5 w-3.5 align-[-2px] transition-transform duration-200 group-hover:translate-x-0.5" />
      </span>
    </span>
  )
}

export function AboutPage({ closing = false, onBack, onOpenDocs, onOpenModelsDocs, onOpenStory, onTrySmartAssist, appIcon, onAppIconChange, theme, onRemoveModel, onDeleteAllData, remoteImages, onRemoteImagesChange }: AboutPageProps) {
  const { keyStyle, setKeyStyle } = useKeyStyle()
  const { t, lang, setLang } = useI18n()
  const pt = lang === 'pt-BR'
  /** Pick the copy for the current language. */
  const x = <T,>(en: T, ptBR: T): T => (pt ? ptBR : en)
  const strong = 'font-medium text-ink dark:text-dark-ink'
  // #privacy (the start screen's "Privacy & storage" link) opens About scrolled to that section.
  useEffect(() => {
    const go = () => {
      if (window.location.hash === '#privacy') window.document.getElementById('privacy')?.closest('section')?.scrollIntoView({ block: 'start' })
    }
    const timer = window.setTimeout(go, 60) // after the page's enter animation has laid it out
    window.addEventListener('hashchange', go)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('hashchange', go)
    }
  }, [])

  return (
    <KeyStyleContext.Provider value={keyStyle}>
    <main className={`scroll-area min-h-0 flex-1 overflow-y-auto ${closing ? 'anim-fade-out' : 'anim-fade'}`}>
      <div className={`mx-auto w-full max-w-[760px] px-4 py-8 sm:px-6 sm:py-10 ${closing ? 'anim-stagger-out' : 'anim-stagger'}`}>
        <button
          type="button"
          onClick={onBack}
          className="tap -ml-2 mb-8 inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm text-ink-muted transition-colors hover:text-accent dark:text-dark-ink-muted dark:hover:text-dark-accent"
        >
          <ArrowLeft className="h-4 w-4" /> {t('about.back')}
        </button>

        <h1 className="text-2xl font-semibold tracking-tight">{t('app.name')}</h1>
        <p className="mt-1 text-sm font-medium text-accent dark:text-dark-accent">{t('app.tagline')}</p>
        <p className="mt-3 text-sm leading-6 text-ink-muted dark:text-dark-ink-muted">
          {x(
            'A quiet place to read and write Markdown — with a small, local assistant that notices what you meant to write and offers to fix it. Nothing you open here ever leaves your browser.',
            'Um lugar tranquilo para ler e escrever Markdown, com um pequeno assistente local que identifica o que você quis escrever e oferece a correção. Nada do que você abre aqui sai do seu navegador.',
          )}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
          <button
            type="button"
            onClick={onOpenStory}
            className="tap group inline-flex items-start gap-1.5 text-left text-sm font-medium text-accent hover:underline dark:text-dark-accent"
          >
            {/* If the label wraps (a narrow phone), the icon stays on the first line and the arrow on the last word. */}
            <Milestone className="mt-0.5 h-4 w-4 shrink-0" />
            <NoOrphanArrow text={x('The story: the decisions and models behind Marksage', 'A história por trás do Marksage')} />
          </button>
          <a
            href={SOURCE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="tap group inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline dark:text-dark-accent"
          >
            <Code2 className="h-4 w-4" />
            {x('Source on GitHub', 'Código-fonte no GitHub')}
            <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
          </a>
        </div>

        <Section title="Smart Assist" badge={x('local · on by default', 'local · ligado por padrão')}>
          <p className="mb-4 text-sm leading-6 text-ink-muted dark:text-dark-ink-muted">
            {x(
              <>It’s on from the start in <strong className={strong}>Rules</strong> mode; switch modes or turn it off from the <strong className={strong}>Assist</strong> menu in the editor header (the sparkle button on phones). It never changes your text on its own — it only suggests, and only when it’s confident. <Keys k={['tab']} /> accepts, <Keys k={['esc']} /> dismisses, <Keys k={['mod', 'z']} /> undoes. The icon on a suggestion says what kind of fix it is; a ✦ means the local AI model made the call; click the card to see where it applies. Want to see it at work? <button type="button" onClick={onTrySmartAssist} className="font-medium text-accent underline decoration-current/40 underline-offset-2 hover:decoration-current dark:text-dark-accent">Try it on a sample document</button></>,
              <>O Smart Assist já vem ligado, no modo <strong className={strong}>Regras</strong>, que usa só regras heurísticas. Para trocar de modo ou desligar, use o menu <strong className={strong}>Assist</strong> no cabeçalho do editor (o botão ✦ no celular). Ele nunca altera o texto sozinho: só sugere, e só quando tem confiança. <Keys k={['tab']} /> aceita, <Keys k={['esc']} /> ignora e <Keys k={['mod', 'z']} /> desfaz. O ícone de cada sugestão mostra o tipo de correção; o ✦ indica que quem decidiu foi o modelo de IA local. Clique no card para ver onde a sugestão se aplica. Quer ver funcionando? <button type="button" onClick={onTrySmartAssist} className="font-medium text-accent underline decoration-current/40 underline-offset-2 hover:decoration-current dark:text-dark-accent">Testar com um documento de exemplo</button></>,
            )}
          </p>
          <Feature icon={<Code2 />} title={x('Code block languages', 'Linguagem dos blocos de código')}>
            {x(
              <>Leave a code block (<code>```</code>) without a language and it suggests one (TypeScript, Python, Bash, SQL and 16 more), so your code gets properly labeled. When two languages fit (JavaScript or TypeScript, C or C++), <strong className={strong}>Rules + AI</strong> offers both and lets you pick.</>,
              <>Deixe um bloco de código (<code>```</code>) sem linguagem e ele sugere uma (TypeScript, Python, Bash, SQL e mais 16), para o código ficar identificado corretamente. Quando duas linguagens são possíveis (JavaScript ou TypeScript, C ou C++), o modo <strong className={strong}>Regras + IA</strong> oferece as duas para você escolher.</>,
            )}
          </Feature>
          <Feature icon={<Table />} title={x('Smart paste', 'Copia & cola inteligente')}>
            {x(
              'Paste CSV, spreadsheet cells, terminal output, bullet lists or JSON — your paste lands untouched, then you’re offered a clean Markdown table, list or code block.',
              'Cole CSV, células de planilha, saída de terminal, listas ou JSON. O que você colou entra do jeito que veio; depois, o Marksage oferece converter em uma tabela, uma lista ou um bloco de código já formatados em Markdown.',
            )}
          </Feature>
          <Feature icon={<Heading />} title={x('Structure hints', 'Dicas de formatação')}>
            {x(
              <>Catches the near-misses: <code>**Title**</code> used as a heading, <code>#Heading</code> without a space, <code>-item</code>, <code>1)item</code>, <code>1- item</code>, <code>• item</code> pasted from a document, <code>== Title ==</code>, and links broken by a space, <code>[text] (url)</code>.</>,
              <>Identifica os pequenos erros de formatação: <code>**Título**</code> usado como título, <code>#Título</code> sem espaço, <code>-item</code>, <code>1)item</code>, <code>1- item</code>, <code>• item</code> colado de outro documento, <code>== Título ==</code> e links quebrados por um espaço, <code>[texto] (url)</code>.</>,
            )}
          </Feature>
          <Feature icon={<Gauge />} title={x('Readability dots', 'Pontos de legibilidade')}>
            {x(
              <>Each <code>##</code> section gets a subtle dot in the preview — green to red — with a tooltip. Works in English and Portuguese.</>,
              <>Cada seção <code>##</code> ganha um pontinho discreto na pré-visualização, do verde ao vermelho, com uma dica ao passar o mouse. Funciona em português e em inglês.</>,
            )}
          </Feature>
          <Feature icon={<ListTree />} title={x('Outline & document insights', 'Estrutura e análise do documento')}>
            {x(
              <>The <strong className={strong}>Outline</strong> panel lists every section with what it is — setup, reference, security and 13 more — and its key sentence; click one to jump there. Types come from the headings; in <strong className={strong}>Rules + AI</strong> mode, Marksage’s section AI model also reads the text under headings that don’t say. Its <strong className={strong}>Document</strong> tab sums the whole file up: what it looks like (README, guide, technical docs…), reading time, readability, tone signals, its section types (click one to go to that section, again for the next) and things worth a look, like a broken heading hierarchy (an H2 followed straight by an H4) or images without alt text. Its <strong className={strong}>Suggestions</strong> tab lists everything Smart Assist could fix in the whole document; click one and the suggestion opens right there in the editor.</>,
              <>O painel <strong className={strong}>Estrutura</strong> lista cada seção com o que ela é (instalação, referência, segurança e mais 13) e a frase-chave dela; clique para ir até a seção. Os tipos vêm dos títulos. No modo <strong className={strong}>Regras + IA</strong>, o modelo de IA do Marksage que lê seções de texto também entra em ação quando o título não deixa claro o que é a seção. A aba <strong className={strong}>Documento</strong> resume o arquivo inteiro: com o que ele se parece (README, guia, documentação técnica…), tempo de leitura, legibilidade, sinais de tom, os tipos das seções do texto (clique em um para ir até a seção, e de novo para a próxima) e o que vale conferir, como uma hierarquia de títulos quebrada (um H2 seguido direto de um H4) ou imagens sem texto alternativo. A aba <strong className={strong}>Sugestões</strong> lista tudo o que o Smart Assist poderia corrigir no documento; clique em uma e a sugestão abre ali mesmo, no editor.</>,
            )}
          </Feature>
          <Feature icon={<StickyNote />} title={x('Review notes for your AI', 'Notas de revisão para a sua IA')}>
            {x(
              <>AI writes good Markdown; reviewing it is still yours. In the <strong className={strong}>Outline</strong>, the <strong className={strong}>+</strong> on a section leaves a note on it (“confirm this number”, “split this table”) — or, in the preview, <strong className={strong}>Note</strong> next to a heading, which then shows how many notes its section has. A note can also be on one line or any text you select: the <strong className={strong}>+</strong> by a line number in the editor, <strong className={strong}>⌘/Ctrl + Alt + M</strong> on a selection, or <strong className={strong}>Note</strong> by text selected in the preview. It shows that line and quote (click to go there), the text is underlined in the preview, and the note follows the text if it moves; if it’s rewritten, the note says <strong className={strong}>Text changed</strong>. Notes stay with the document in this browser — never inside the file — and follow their section when the text around it changes; a note whose heading was removed or renamed waits under <strong className={strong}>Notes on removed sections</strong>, ready to attach elsewhere. <strong className={strong}>Copy for AI</strong> turns them into one precise request: an instruction, then each section’s path and lines with your notes — optionally with each section’s text, and asking for only the changed sections. Paste it into your AI chat. Then bring the reply back: <strong className={strong}>Review reply</strong> reads it from the clipboard (or you paste it in) and shows each change under the note it answers, then the notes it didn’t address and, in amber, <strong className={strong}>changes nobody asked for</strong>. Accept or reject each one (<strong className={strong}>J</strong> / <strong className={strong}>K</strong> move, <strong className={strong}>A</strong> / <strong className={strong}>R</strong>) or all on notes; <strong className={strong}>Apply</strong> makes them one edit — one ⌘Z takes it back — and marks <strong className={strong}>Done</strong> the notes whose changes you all accepted. The reply is never stored. Also in the command palette: add a note at the caret’s section, on the selection or on the line, copy them, review the reply.</>,
              <>A IA escreve bem em Markdown; revisar ainda é com você. Na <strong className={strong}>Estrutura</strong>, o <strong className={strong}>+</strong> de uma seção deixa uma nota nela (“confirmar este número”, “dividir esta tabela”) — ou, na visualização, <strong className={strong}>Nota</strong> ao lado de um título, que depois mostra quantas notas a seção tem. A nota também pode ser em uma linha ou em qualquer trecho que você selecionar: o <strong className={strong}>+</strong> ao lado do número da linha no editor, <strong className={strong}>⌘/Ctrl + Alt + M</strong> em uma seleção, ou <strong className={strong}>Nota</strong> ao lado do texto selecionado na visualização. Ela mostra a linha e o trecho (clique para ir até lá), o texto fica sublinhado na visualização, e a nota acompanha o trecho se ele mudar de lugar; se ele for reescrito, a nota avisa <strong className={strong}>Texto alterado</strong>. As notas ficam com o documento neste navegador — nunca dentro do arquivo — e acompanham a seção quando o texto em volta muda; uma nota cujo título foi removido ou renomeado espera em <strong className={strong}>Notas de seções removidas</strong>, pronta para ser anexada em outro lugar. <strong className={strong}>Copiar para a IA</strong> transforma tudo em um pedido preciso: uma instrução e, para cada seção, o caminho e as linhas com as suas notas — se quiser, com o texto de cada seção, pedindo só as seções alteradas. Cole no chat da sua IA. Depois, traga a resposta de volta: <strong className={strong}>Revisar resposta</strong> lê a resposta da área de transferência (ou você cola) e mostra cada mudança embaixo da nota que ela responde; depois vêm as notas sem resposta e, em âmbar, as <strong className={strong}>mudanças que ninguém pediu</strong>. Aceite ou rejeite cada uma (<strong className={strong}>J</strong> / <strong className={strong}>K</strong> navegam, <strong className={strong}>A</strong> / <strong className={strong}>R</strong>) ou todas das notas; <strong className={strong}>Aplicar</strong> faz delas uma edição só — um ⌘Z desfaz — e marca como <strong className={strong}>feitas</strong> as notas com todas as mudanças aceitas. A resposta nunca fica guardada. Também na paleta de comandos: adicionar nota na seção do cursor, no trecho selecionado ou na linha, copiar as notas, revisar a resposta.</>,
            )}
          </Feature>
          <p className="mt-4 text-xs leading-5 text-ink-muted dark:text-dark-ink-muted">
            {x(
              <>Modes: <strong className="font-medium">Rules</strong> runs instantly with no download — rules for every question. <strong className="font-medium">Rules + AI</strong> adds Marksage’s own small models where they get clearly more right than the rules: one for code-block languages (385 KB, trained on ~64k real code blocks) and one for section types in the Outline (385 KB, trained on ~27k real doc sections, fetched the first time you open it). They run entirely on your device and are downloaded once, then kept in your browser. Everything else stays with the rules: models for structure hints and paste types were trained too, but on real text they didn’t do clearly better than the rules, so they aren’t used.</>,
              <>Modos: o <strong className="font-medium">Regras</strong> funciona out of the box: na hora, sem download, com regras heurísticas para todas as perguntas. O <strong className="font-medium">Regras + IA</strong> adiciona os pequenos modelos de IA do próprio Marksage onde eles acertam claramente mais que as regras: um para a linguagem dos blocos de código (385 KB, treinado com ~64 mil blocos de código reais) e um para os tipos de seção na Estrutura (385 KB, treinado com ~27 mil seções reais de documentação, baixado na primeira vez que você abre a Estrutura). Eles rodam inteiramente no seu dispositivo, são baixados uma vez e ficam guardados no navegador. O resto continua com as regras: também treinamos modelos para as dicas de formatação e para os tipos de conteúdo colado, mas em texto real eles não se saíram claramente melhor que as regras, então ficaram de fora.</>,
            )}
          </p>
          <ModeTable x={x} />
          {/* The two docs pages, as text links like the ones at the top. The sample is a link in the intro above
              (and in Reading & writing): the start screen's button is the one call to action (Pablo). */}
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
            <button type="button" onClick={onOpenDocs} className="tap group inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline dark:text-dark-accent">
              <BookOpen className="h-4 w-4" /> {x('How Smart Assist works', 'Como o Smart Assist funciona')}
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>
            <button type="button" onClick={onOpenModelsDocs} className="tap group inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline dark:text-dark-accent">
              <Brain className="h-4 w-4" /> {x('How the models work', 'Como os modelos funcionam')}
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>
          </div>
        </Section>

        <Section title={x('Reading & writing', 'Leitura e escrita')}>
          <Feature icon={<FileText />} title={x('Open anything Markdown', 'Abra qualquer Markdown')}>
            {x(
              <>Drag a Markdown file anywhere onto the window, use <strong className={strong}>Open</strong>, paste text straight onto the empty page, or start writing. <code>.md</code>, <code>.markdown</code> and <code>.mdx</code> open (MDX’s JSX shows as plain text), as do <code>.mdown</code>, <code>.mkd</code>, <code>.mkdn</code> and <code>.mdwn</code>; plain <code>.txt</code> doesn’t. If the browser won’t let <strong className={strong}>Paste</strong> read your clipboard, a new document opens for you to paste into. New here? <button type="button" onClick={onTrySmartAssist} className="font-medium text-accent underline decoration-current/40 underline-offset-2 hover:decoration-current dark:text-dark-accent">Try it on a sample document</button> opens a small README with slips left in on purpose — a one-minute tour of Smart Assist, in the app’s language until you edit it.</>,
              <>Arraste um arquivo Markdown para qualquer lugar da janela, use <strong className={strong}>Abrir</strong>, cole o texto direto na página vazia ou comece a escrever. O Marksage suporta <code>.md</code>, <code>.markdown</code> e <code>.mdx</code> (o JSX do MDX aparece como texto), além de <code>.mdown</code>, <code>.mkd</code>, <code>.mkdn</code> e <code>.mdwn</code>; um <code>.txt</code> comum, não. Se o navegador não deixar o <strong className={strong}>Colar</strong> ler a área de transferência, o Marksage abre um documento novo para você colar nele. Primeira vez aqui? <button type="button" onClick={onTrySmartAssist} className="font-medium text-accent underline decoration-current/40 underline-offset-2 hover:decoration-current dark:text-dark-accent">Testar com um documento de exemplo</button> abre um pequeno README com erros deixados de propósito: um tour de um minuto pelo Smart Assist, no idioma do app até você editar o texto.</>,
            )}
          </Feature>
          <Feature icon={<Columns2 />} title={x('Live split editor', 'Editor lado a lado, em tempo real')}>
            {x(
              <>Opened and pasted files show the preview first, for reading — start typing and the editor opens right there, with your keystroke in it. Edit on the right, watch the preview update on the left. Drag the divider to resize; double-click it to reset. Line numbers follow wrapped lines, and the caret’s line is brighter; the footer counts lines, words and characters and shows the file size. Above the preview, a bar says what the document is — its type, or its name — next to <strong className={strong}>Copy Markdown</strong> and one icon per <strong className={strong}>Outline</strong> tab (<strong className={strong}>Outline</strong>, <strong className={strong}>Document</strong>, <strong className={strong}>Suggestions</strong>): each opens the panel there, and a second click closes it; the type opens the <strong className={strong}>Document</strong> tab the same way. While the bar is on screen, the header’s <strong className={strong}>Outline</strong> button steps aside. On phones the editor comes first. On long documents, two small buttons in the corner of the preview take you to the start or the end — and typing stays smooth: the preview catches up a moment later, re-rendering only the section you changed.</>,
              <>Arquivos abertos e colados aparecem primeiro na pré-visualização, para leitura. Comece a digitar e o editor abre ali mesmo, já com o que você digitou. Você edita à direita e vê a pré-visualização mudar à esquerda. Arraste o divisor para redimensionar; um duplo clique volta ao tamanho padrão. Os números de linha acompanham as linhas quebradas, e o da linha do cursor fica mais forte. O rodapé conta linhas, palavras e caracteres e mostra o tamanho do arquivo. Acima da pré-visualização, uma barra diz o que é o documento (o tipo, ou o nome), ao lado de <strong className={strong}>Copiar Markdown</strong> e de um ícone para cada aba da <strong className={strong}>Estrutura</strong> (<strong className={strong}>Estrutura</strong>, <strong className={strong}>Documento</strong>, <strong className={strong}>Sugestões</strong>). Cada ícone abre o painel naquela aba, e um segundo clique fecha; o tipo abre a aba <strong className={strong}>Documento</strong> do mesmo jeito. Enquanto a barra está na tela, o botão <strong className={strong}>Estrutura</strong> do cabeçalho some. No celular, o editor vem primeiro. Em documentos longos, dois botões pequenos no canto da pré-visualização levam ao início ou ao fim, e a digitação continua fluida: a pré-visualização se atualiza um instante depois, refazendo só a seção que você mudou.</>,
            )}
          </Feature>
          <Feature icon={<WandSparkles />} title={x('Format from the palette', 'Formatação pela paleta')}>
            {x(
              <>Select some lines and press <Keys k={['mod', 'k']} />: under <strong className={strong}>Format</strong>, they become a list (bulleted, numbered or tasks), a quote, a table or a code block; a heading moves one level up or down; bold, italic and links come off. Lists, headings and quotes work on the caret’s line too. Each change is one step: <strong className={strong}>Undo</strong> on the notice that follows, or <Keys k={['mod', 'z']} />, takes it back.</>,
              <>Selecione algumas linhas e aperte <Keys k={['mod', 'k']} />: em <strong className={strong}>Formatar</strong>, elas viram lista (com marcadores, numerada ou de tarefas), citação, tabela ou bloco de código; um título sobe ou desce um nível; negrito, itálico e links saem. Listas, títulos e citações também funcionam na linha do cursor. Cada mudança é um passo só: <strong className={strong}>Desfazer</strong>, no aviso que aparece, ou <Keys k={['mod', 'z']} /> volta atrás.</>,
            )}
          </Feature>
          <Feature icon={<Save />} title={x('Autosave', 'Salvamento automático')}>
            {x(
              'Your current document is kept in this browser — saved as you type and again the moment you reload, close the tab or switch apps — so a refresh never loses work. If a document is too large for the browser to keep, Marksage tells you to export it. Big files: from a million characters (about 1 MB) Marksage notes that editing may be slow; over 5 million (about 5 MB) they open read-only and aren’t kept. An asterisk next to the filename means there are changes you haven’t exported.',
              'O documento atual fica salvo automaticamente neste navegador: enquanto você digita e, de novo, quando você recarrega a página, fecha a aba ou troca de app. Por isso, você não perde nada ao recarregar. Se um documento for grande demais para o navegador guardar, o Marksage avisa para você exportar. Arquivos grandes: a partir de um milhão de caracteres (cerca de 1 MB), o Marksage avisa que a edição pode ficar lenta; acima de 5 milhões (cerca de 5 MB), eles abrem só para leitura e não são salvos. Um asterisco ao lado do nome indica alterações que você ainda não exportou.',
            )}
          </Feature>
          <Feature icon={<History />} title={x('Recent documents', 'Documentos recentes')}>
            {x(
              <>Every document you open, paste or write is kept in <strong className={strong}>Recent</strong> (clock icon, or <Keys k={['mod', 'shift', 'h']} />), so you can switch between them freely; in the menu, typing 1–9 opens one straight away. The ✕ next to a document’s name closes it and goes back to the start screen (also <strong className={strong}>Close document</strong> in the phone menu and <strong className={strong}>Start screen</strong> in ⌘K) — it stays in <strong className={strong}>Recent</strong>. The 15 most recent are kept, only in this browser: a new one pushes the oldest out, and documents over 400,000 characters aren’t kept there.</>,
              <>Todo documento que você abre, cola ou escreve fica em <strong className={strong}>Recentes</strong> (ícone de relógio, ou <Keys k={['mod', 'shift', 'h']} />), e você alterna entre eles à vontade. No menu, digitar de 1 a 9 abre um documento na hora. O ✕ ao lado do nome fecha o documento e volta para a tela inicial (também <strong className={strong}>Fechar documento</strong> no menu do celular e <strong className={strong}>Tela inicial</strong> no ⌘K); ele continua em <strong className={strong}>Recentes</strong>. Ficam os 15 mais recentes, só neste navegador: quando entra um novo, o mais antigo sai da lista, e documentos com mais de 400.000 caracteres não ficam ali.</>,
            )}
          </Feature>
          <Feature icon={<Download />} title={x('Name, export & copy', 'Nome, exportação e cópia')}>
            {x(
              <>Click the document’s name in the header to rename it (on a phone: ⋯ → <strong className={strong}>Rename…</strong>). <strong className={strong}>Export</strong> asks for the file name first — your document’s name or, if it has none yet, one inferred from its first heading — and that name sticks. A file you opened downloads as it was written: Windows line endings (CRLF) and a byte-order mark stay, so git shows only what you changed. <Keys k={['mod', 's']} /> opens it, and pressing it again downloads at once. <strong className={strong}>Save as PDF</strong>, in the same panel, opens the print dialog with the rendered document alone — in the app’s theme, paginated, code highlighting included — under that name; choose “Save as PDF” there. Or copy the whole text as Markdown in one click (<strong className={strong}>Copy Markdown</strong>).</>,
              <>Clique no nome do documento, no cabeçalho, para renomear (no celular: ⋯ → <strong className={strong}>Renomear…</strong>). O <strong className={strong}>Exportar</strong> pede primeiro o nome do arquivo: o nome do documento ou, se ele ainda não tiver um, um nome inferido do primeiro título. Esse nome passa a valer para o documento. Um arquivo que você abriu é baixado como foi escrito: as quebras de linha do Windows (CRLF) e a marca de ordem de bytes (BOM) continuam, então o git mostra só o que você mudou. <Keys k={['mod', 's']} /> abre o <strong className={strong}>Exportar</strong>; apertando novamente, o download acontece na hora. O <strong className={strong}>Salvar como PDF</strong>, no mesmo painel, abre a janela de impressão só com o documento renderizado, no tema do app, em páginas e com o destaque de código, usando esse nome. Nela, escolha “Salvar como PDF”. Ou copie todo o texto em Markdown com um clique (<strong className={strong}>Copiar Markdown</strong>).</>,
            )}
          </Feature>
          <Feature icon={<ClipboardPaste />} title={x('GitHub Flavored Markdown', 'Markdown no padrão do GitHub')}>
            {x(
              'Tables, task lists, strikethrough and autolinks render out of the box, and code blocks get syntax colors (about 30 languages) and a copy button. A ```mermaid block is drawn as its diagram, with a switch back to its code — Mermaid downloads about 650 KB the first time a document has one.',
              'Tabelas, listas de tarefas, texto tachado e links automáticos funcionam sem configurar nada, e os blocos de código ganham cores de sintaxe (cerca de 30 linguagens) e um botão de copiar. Um bloco ```mermaid aparece desenhado como diagrama, com um botão para ver o código. O Mermaid baixa cerca de 650 KB na primeira vez que um documento tem um diagrama.',
            )}
          </Feature>
          <Feature icon={<Moon />} title={x('Light & dark', 'Claro e escuro')}>
            {x('Remembered between visits — as are your language, icon and accent.', 'O Marksage vai se lembrar da sua escolha entre uma visita e outra, assim como do idioma, do ícone e da cor de destaque.')}
          </Feature>
        </Section>

        <Section title={x('Keyboard shortcuts', 'Atalhos de teclado')}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            {SHORTCUTS.map(([k, en, ptBR, browser]) => (
              <div key={k.join('+')} className="contents">
                <dt>
                  <Keys k={k} />
                </dt>
                <dd className="text-ink-muted dark:text-dark-ink-muted">
                  {x(en, ptBR)}
                  {browser && <span aria-hidden> *</span>}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs leading-5 text-ink-muted dark:text-dark-ink-muted">
            {x(
              <>* Your browser may keep these keys for itself — Opera, for one, opens its assistant on <Keys k={['mod', 'o']} />. If one doesn’t work, use <Keys k={['mod', 'k']} /> (it always does) or the buttons in the header.</>,
              <>* Alguns navegadores reservam esses atalhos para si: o Opera, por exemplo, abre o próprio assistente com <Keys k={['mod', 'o']} />. Se um deles não funcionar, use o <Keys k={['mod', 'k']} /> (que sempre funciona) ou os botões do cabeçalho.</>,
            )}
          </p>
        </Section>

        <Section title={x('Privacy & storage', 'Privacidade e armazenamento')}>
          <div id="privacy" />
          <Feature icon={<Lock />} title={x('Local-first, always', 'Local-first, sempre')}>
            {x(
              'No accounts and no uploads: the website only delivers the app’s files. Files are read by your browser and Smart Assist runs on your device — nothing you open or write is sent anywhere.',
              'Sem contas e sem uploads: o site só entrega os arquivos do app. Quem lê os arquivos é o seu navegador, e o Smart Assist roda no seu dispositivo. Nada do que você abre ou escreve sai do seu dispositivo.',
            )}
          </Feature>
          <Feature icon={<ImageOff />} title={x('Images from the web', 'Imagens da web')}>
            {x(
              'An image in a document that points to another website isn’t loaded unless you turn this on: loading it tells that site your IP address and browser — a downloaded file could use it as a tracking pixel. Turned on, images load without saying where you read them (no referrer).',
              'Uma imagem de outro site dentro de um documento só carrega se você ativar esta opção. O motivo: para mostrar a imagem, o navegador pede o arquivo a esse site, e o pedido revela o seu endereço IP e qual navegador você usa. Quem manda um arquivo assim pode usar uma imagem invisível para saber quando e de onde o documento foi aberto. Com a opção ativada, as imagens carregam sem dizer ao site em que página você está (sem o cabeçalho Referer).',
            )}
            <label className="mt-2 flex w-fit cursor-pointer items-center gap-2 text-xs font-medium text-ink dark:text-dark-ink">
              <button
                type="button"
                role="switch"
                aria-checked={remoteImages}
                onClick={() => onRemoteImagesChange(!remoteImages)}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${remoteImages ? 'bg-accent dark:bg-dark-accent' : 'bg-line dark:bg-dark-line'}`}
              >
                <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform duration-200 ${remoteImages ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
              </button>
              {x('Load images from the web', 'Carregar imagens da web')}
            </label>
          </Feature>
          <Feature icon={<HardDrive />} title={x('What’s kept in this browser', 'O que fica guardado neste navegador')}>
            {x(
              <>Only on this device, in your browser’s local storage: the open document and up to 15 <span className={strong}>recent documents</span> (with your <span className={strong}>review notes</span> on them), and your <span className={strong}>settings</span> (theme, language, icon, key style, editor split, Smart Assist mode, whether the Outline is open, whether images from the web load, whether you’ve seen the Rules + AI download notice). If you pick <span className={strong}>Rules + AI</span>, its model files (385 KB for code languages, plus 385 KB for section types once you open the Outline) are kept in the browser cache so they download once. It all stays until you clear it.</>,
              <>Só neste dispositivo, no armazenamento local do navegador: o documento aberto e até 15 <span className={strong}>documentos recentes</span> (com as suas <span className={strong}>notas de revisão</span>), além das suas <span className={strong}>configurações</span> (tema, idioma, ícone, estilo das teclas, divisão do editor, modo do Smart Assist, se a Estrutura está aberta, se imagens da web carregam, se você já viu o aviso de download do Regras + IA). Se você escolher o <span className={strong}>Regras + IA</span>, os arquivos dos modelos (385 KB para linguagens de código e mais 385 KB para tipos de seção, quando você abre a Estrutura) ficam no cache do navegador, para serem baixados só uma vez. Tudo fica guardado até você apagar.</>,
            )}
          </Feature>
          <Feature icon={<Cookie />} title={x('No cookies, no tracking', 'Sem cookies, sem rastreamento')}>
            {x(
              'No cookies, analytics, ads or third-party services — even the fonts are your system’s. Everything listed under “What’s kept in this browser” is stored only because a feature you use needs it, which is why there’s no cookie banner. The server that hosts this site may keep standard technical logs (such as IP address and time) to deliver it.',
              'Sem cookies, analytics, anúncios ou serviços de terceiros: até as fontes são as do seu sistema. Tudo o que está listado em “O que fica guardado neste navegador” só é guardado porque um recurso que você usa precisa disso, e é por isso que não há banner de cookies. O servidor que hospeda este site pode manter registros técnicos padrão (como endereço IP e horário) para entregar as páginas.',
            )}
          </Feature>
          <Feature icon={<UserRound />} title={x('Who runs Marksage', 'Quem mantém o Marksage')}>
            {x(
              <>Marksage is made and published by <a href="https://github.com/PabloFLPs" target="_blank" rel="noopener noreferrer" className="text-accent underline decoration-current/40 underline-offset-2 hover:decoration-current dark:text-dark-accent">PabloFLPs</a>. Questions about privacy or your data: open an issue on <a href="https://github.com/PabloFLPs/Marksage/issues" target="_blank" rel="noopener noreferrer" className="text-accent underline decoration-current/40 underline-offset-2 hover:decoration-current dark:text-dark-accent">GitHub</a>. Nothing you write in Marksage ever reaches us; <strong className={strong}>Delete all Marksage data</strong>, below, clears what this browser keeps.</>,
              <>O Marksage é feito e publicado por <a href="https://github.com/PabloFLPs" target="_blank" rel="noopener noreferrer" className="text-accent underline decoration-current/40 underline-offset-2 hover:decoration-current dark:text-dark-accent">PabloFLPs</a>. Dúvidas sobre privacidade ou sobre os seus dados: abra uma issue no <a href="https://github.com/PabloFLPs/Marksage/issues" target="_blank" rel="noopener noreferrer" className="text-accent underline decoration-current/40 underline-offset-2 hover:decoration-current dark:text-dark-accent">GitHub</a>. Nada do que você escreve no Marksage chega até nós, e <strong className={strong}>Apagar todos os dados do Marksage</strong>, logo abaixo, limpa o que este navegador guarda.</>,
            )}
          </Feature>
          <StorageControls x={x} onRemoveModel={onRemoveModel} onDeleteAllData={onDeleteAllData} />
        </Section>

        <Section title={x('Open source', 'Código aberto')}>
          <Feature icon={<Scale />} title={x('Free software, AGPL-3.0', 'Software livre, AGPL-3.0')}>
            {x(
              <>Marksage’s code and models are free software under the GNU Affero General Public License v3.0: you can read, change and share them. If you make a changed version available to other people — including over a network, as a website — you must offer them its complete source code, under the same license. The source of this version{APP_VERSION && <> (Marksage {APP_VERSION} — <a href={CHANGELOG_URL} target="_blank" rel="noopener noreferrer" className="text-accent underline decoration-current/40 underline-offset-2 hover:decoration-current dark:text-dark-accent">changelog</a>)</>} is on <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" className="text-accent underline decoration-current/40 underline-offset-2 hover:decoration-current dark:text-dark-accent">GitHub</a>{SOURCE_COMMIT && <> (commit <code>{SOURCE_COMMIT.slice(0, 7)}</code>)</>}; see also the <a href="/LICENSE.txt" target="_blank" rel="noopener" className="text-accent underline decoration-current/40 underline-offset-2 hover:decoration-current dark:text-dark-accent">full license text</a> (SPDX: AGPL-3.0-only).</>,
              <>O código e os modelos do Marksage são software livre, sob a GNU Affero General Public License v3.0: você pode ver, alterar e compartilhar. Se você disponibilizar uma versão alterada para outras pessoas (inclusive pela internet, como um site), precisa oferecer a elas o código-fonte completo dessa versão, sob a mesma licença. O código desta versão{APP_VERSION && <> (Marksage {APP_VERSION} — <a href={CHANGELOG_URL} target="_blank" rel="noopener noreferrer" className="text-accent underline decoration-current/40 underline-offset-2 hover:decoration-current dark:text-dark-accent">changelog</a>)</>} está no <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" className="text-accent underline decoration-current/40 underline-offset-2 hover:decoration-current dark:text-dark-accent">GitHub</a>{SOURCE_COMMIT && <> (commit <code>{SOURCE_COMMIT.slice(0, 7)}</code>)</>}; veja também o <a href="/LICENSE.txt" target="_blank" rel="noopener" className="text-accent underline decoration-current/40 underline-offset-2 hover:decoration-current dark:text-dark-accent">texto completo da licença</a> (SPDX: AGPL-3.0-only).</>,
            )}
          </Feature>
        </Section>

        <Section title={x('Appearance', 'Aparência')}>
          <p className="mb-4 text-sm leading-6 text-ink-muted dark:text-dark-ink-muted">
            {x(
              'App icon and accent color — shown in the browser tab, the header, and across the interface.',
              'Ícone do app e cor de destaque: aparecem na aba do navegador, no cabeçalho e em toda a interface.',
            )}
          </p>
          <AppIconPicker value={appIcon} onChange={onAppIconChange} theme={theme} />
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-muted dark:text-dark-ink-muted">{t('appearance.language')}</p>
            <Segmented<Lang>
              label={t('appearance.language')}
              value={lang}
              onChange={setLang}
              options={LANGS.map((l) => [l.id, l.label, l.short])}
            />
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-muted dark:text-dark-ink-muted">{t('appearance.keyStyle')}</p>
            <Segmented<KeyStyle>
              label={t('appearance.keyStyle')}
              value={keyStyle}
              onChange={setKeyStyle}
              options={[
                ['mac', 'macOS', '⌘ ⇧'],
                ['windows', t('keystyle.windows'), 'Ctrl Shift'],
              ]}
            />
          </div>
        </Section>
      </div>
    </main>
    </KeyStyleContext.Provider>
  )
}

type Pick2 = <T>(en: T, ptBR: T) => T

/** Which questions a model answers in each mode — the same table as docs/SMART-ASSIST.md §1.3 and the README. */
function ModeTable({ x }: { x: Pick2 }) {
  const rules = x('rules', 'regras')
  const rows: [string, string, string][] = [
    [x('Code-block language', 'Linguagem do bloco de código'), rules, x('AI model ✦, or the rules when the model agrees or they’re ≥ 99% sure', 'modelo de IA ✦, ou as regras quando o modelo concorda ou quando elas têm ≥ 99% de certeza')],
    [x('Smart paste', 'Copia & cola inteligente'), rules, x('rules (a pasted code block’s language: as above)', 'regras (a linguagem de um bloco de código colado: como acima)')],
    [x('Structure hints', 'Dicas de formatação'), rules, rules],
    [x('Readability', 'Legibilidade'), rules, rules],
    [x('Outline section types', 'Tipos de seção na Estrutura'), x('rules (from the heading)', 'regras (pelo título)'), x('rules (from the heading), then the section AI model ✦', 'regras (pelo título), depois o modelo de IA de seções de texto ✦')],
  ]
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-left text-xs leading-5 text-ink-muted dark:text-dark-ink-muted">
        <thead>
          <tr className="border-b border-line dark:border-dark-line">
            <th className="py-1.5 pr-3 font-medium text-ink dark:text-dark-ink">{x('Question', 'Pergunta')}</th>
            <th className="py-1.5 pr-3 font-medium text-ink dark:text-dark-ink">{x('Rules', 'Regras')}</th>
            <th className="py-1.5 font-medium text-ink dark:text-dark-ink">{x('Rules + AI', 'Regras + IA')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([q, h, m]) => (
            <tr key={q} className="border-b border-line last:border-0 dark:border-dark-line">
              <td className="py-1.5 pr-3 text-ink dark:text-dark-ink">{q}</td>
              <td className="py-1.5 pr-3">{h}</td>
              <td className={`py-1.5 ${m === h ? '' : 'text-accent dark:text-dark-accent'}`}>{m}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Remove the downloaded models / delete everything Marksage keeps in this browser. */
function StorageControls({ x, onRemoveModel, onDeleteAllData }: { x: Pick2; onRemoveModel: () => Promise<void>; onDeleteAllData: () => Promise<void> }) {
  const [hasModel, setHasModel] = useState(false)
  const [removed, setRemoved] = useState(false)
  const [confirmAll, setConfirmAll] = useState(false)
  useEffect(() => {
    let alive = true
    hasDownloadedModel().then((v) => alive && setHasModel(v))
    return () => {
      alive = false
    }
  }, [])
  const btn =
    'press inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line px-3 text-xs font-medium text-ink transition-colors hover:border-red-500 hover:text-red-600 dark:border-dark-line dark:text-dark-ink dark:hover:border-red-400 dark:hover:text-red-400'
  return (
    <div className="flex flex-wrap items-center gap-2 pl-7">
      {hasModel && (
        <button
          type="button"
          className={btn}
          onClick={async () => {
            await onRemoveModel()
            setHasModel(false)
            setRemoved(true)
          }}
        >
          <Trash2 className="h-3.5 w-3.5" /> {x('Remove downloaded models', 'Remover os modelos baixados')}
        </button>
      )}
      {removed && (
        <span role="status" className="anim-rise text-xs text-ink-muted dark:text-dark-ink-muted">
          {x('Models removed — Smart Assist is back on Rules.', 'Modelos removidos. O Smart Assist voltou para o modo Regras.')}
        </span>
      )}
      {confirmAll ? (
        <span className="anim-rise inline-flex flex-wrap items-center gap-2 text-xs">
          <span className="text-ink-muted dark:text-dark-ink-muted">
            {x('Delete the open document, recent documents, settings and the models from this browser?', 'Apagar deste navegador o documento aberto, os recentes, as configurações e os modelos?')}
          </span>
          <button type="button" onClick={onDeleteAllData} className="rounded px-1 font-medium text-red-600 hover:underline dark:text-red-400">
            {x('Delete everything', 'Apagar tudo')}
          </button>
          <button type="button" onClick={() => setConfirmAll(false)} className="rounded px-1 text-ink-muted hover:text-ink dark:text-dark-ink-muted dark:hover:text-dark-ink">
            {x('Cancel', 'Cancelar')}
          </button>
        </span>
      ) : (
        <button type="button" className={btn} onClick={() => setConfirmAll(true)}>
          <Trash2 className="h-3.5 w-3.5" /> {x('Delete all Marksage data', 'Apagar todos os dados do Marksage')}
        </button>
      )}
    </div>
  )
}

function Section({ title, badge, children }: { title: string; badge?: string; children: ReactNode }) {
  return (
    <section className="mt-12 scroll-mt-6 anim-rise">
      <h2 className="mb-5 flex items-baseline gap-2 border-b border-line pb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted dark:border-dark-line dark:text-dark-ink-muted">
        {title}
        {badge && (
          <span className="font-normal normal-case tracking-normal text-accent dark:text-dark-accent">
            <span className="sr-only"> — </span>
            {badge}
          </span>
        )}
      </h2>
      {children}
    </section>
  )
}

function Feature({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="group mb-5 flex gap-3">
      <span className="mt-0.5 shrink-0 text-accent transition-transform duration-200 group-hover:scale-125 group-hover:-rotate-6 dark:text-dark-accent [&>svg]:h-4 [&>svg]:w-4">{icon}</span>
      <div>
        <h3 className="text-sm font-medium">{title}</h3>
        <p className="mt-1 text-sm leading-6 text-ink-muted dark:text-dark-ink-muted [&_code]:rounded [&_code]:bg-surface-soft [&_code]:px-1 [&_code]:font-mono [&_code]:text-[0.85em] dark:[&_code]:bg-dark-surface-raised">
          {children}
        </p>
      </div>
    </div>
  )
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-line bg-surface-soft px-1.5 py-0.5 font-mono text-[11px] text-ink dark:border-dark-line dark:bg-dark-surface-raised dark:text-dark-ink">
      {children}
    </kbd>
  )
}

function Keys({ k }: { k: KeyToken[] }) {
  const style = useContext(KeyStyleContext)
  return (
    <span className="inline-flex items-center gap-0.5 align-baseline">
      {k.map((t, i) => (
        <span key={t} className="inline-flex items-center gap-0.5">
          {style === 'windows' && i > 0 && <span className="text-[10px] text-ink-muted dark:text-dark-ink-muted">+</span>}
          <Kbd>{keyLabel(t, style)}</Kbd>
        </span>
      ))}
    </span>
  )
}

function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: T
  onChange: (v: T) => void
  options: [T, string, string][]
}) {
  const index = Math.max(0, options.findIndex(([id]) => id === value))
  return (
    <div role="radiogroup" aria-label={label} className="relative flex w-full rounded-md border border-line p-0.5 sm:inline-flex sm:w-auto dark:border-dark-line">
      <span
        aria-hidden
        className="absolute inset-y-0.5 left-0.5 rounded bg-accent/10 transition-transform duration-200 ease-out dark:bg-dark-accent/15"
        style={{ width: `calc(${100 / options.length}% - 2px)`, transform: `translateX(${index * 100}%)` }}
      />
      {options.map(([id, text, hint]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={value === id}
          onClick={() => onChange(id)}
          className={`relative z-10 flex min-w-0 flex-1 flex-col items-center rounded px-3 py-1 text-xs sm:w-36 sm:flex-none ${
            value === id ? 'text-accent dark:text-dark-accent' : 'text-ink-muted hover:text-ink dark:text-dark-ink-muted dark:hover:text-dark-ink'
          }`}
        >
          <span className="font-medium">{text}</span>
          <span className="font-mono text-[10px]">{hint}</span>
        </button>
      ))}
    </div>
  )
}
