// Cole aqui o link da planilha de respostas do Google Forms (ou deixe em branco se for uma aba na mesma planilha Doxa)
var PLANILHA_PEDIDOS_LINK = 'https://docs.google.com/spreadsheets/d/1DiyYzGgMiCDM5b191tFreFjP_vAo0ROHEqxbiBGdNlQ/edit?usp=sharing';
var NOME_ABA_PEDIDOS = 'Respostas ao formulário 1'; // ou 'Pedidos'

var NOME_PASTA_GDRUM = 'gDrum';
var PASTA_GDRUM_LINK_OPCIONAL = 'https://drive.google.com/drive/folders/1PjB-FuDk3A82qbUXpx-ScewHcPfl6PMl?usp=sharing'; // Opcional: cole aqui o link da pasta gDrum do seu Drive (ou deixe em branco que ele cria/acha sozinho pelo nome 'gDrum')
var NOME_PASTA_PADS = 'Pads';
var NOME_PASTA_PARTITURAS = 'Partituras';
var PASTA_PARTITURAS_LINK = 'https://drive.google.com/drive/folders/1ZPy4Ef1_pRtRPrVFVBdW-sJ1f2NPLfcT?usp=sharing';
var PASTA_PADS_LINK_OPCIONAL = 'https://drive.google.com/drive/folders/1j1XhrSdZ-3R7HxGz1EBDhrDfOf_igsnf?usp=sharing'; // Opcional: cole o link da pasta Pads ou deixe em branco
// ============================================================================
// CONFIGURAÇÃO DAS PASTAS DO GOOGLE DRIVE (CIFRAS E VS)
// ============================================================================
var NOME_PASTA_CIFRAS = 'Cifras';
var PASTA_CIFRAS_LINK_OPCIONAL = 'https://drive.google.com/drive/folders/1QL_9XXvZLw_R_P-IDoOO61mPkZ0NipKQ?usp=sharing';
var NOME_PASTA_BACKUP_DOCX = 'Backup_Cifras_DOCX';
var VERSICULO_RODAPE_PADRAO_OPCIONAL = ''; // Opcional: se o versículo padrão estiver no corpo do texto (e não no rodapé do Word), cole um trecho dele aqui.

var NOME_PASTA_VS = 'VS';
var NOME_SUBPASTA_MEDLEYS = '_Medleys';
var PASTA_VS_LINK = 'https://drive.google.com/drive/folders/1-pvCkdWgty3Yu5T2z4PeNHoWec49gncM?usp=drive_link';

function autorizarPermissoesDrive() {
  var pastaCifras = obterPastaDeCifras();
  var pastaVs = obterPastaDeVs();
  Logger.log('Pasta de Cifras conectada: ' + (pastaCifras ? pastaCifras.getName() : 'Não localizada'));
  Logger.log('Pasta de VS conectada: ' + (pastaVs ? pastaVs.getName() : 'Não localizada'));
}

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : '';
  if (action === 'castSet') {
    var salaS = String((e.parameter && e.parameter.sala) || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    var dataS = String((e.parameter && e.parameter.data) || '');
    if (salaS && dataS) {
      CacheService.getScriptCache().put('DOXA_CAST_' + salaS, dataS, 21600);
    }
    return ContentService.createTextOutput(JSON.stringify({ status: 'ok', sala: salaS })).setMimeType(ContentService.MimeType.JSON);
  }
  if (action === 'castGet') {
    var salaG = String((e.parameter && e.parameter.sala) || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    var rawG = salaG ? CacheService.getScriptCache().get('DOXA_CAST_' + salaG) : null;
    var tsG = 0;
    if (rawG) {
      try { var pG = JSON.parse(rawG); if (pG && pG.ts) tsG = pG.ts; } catch (eTs) {}
    }
    return ContentService.createTextOutput(JSON.stringify({ status: rawG ? 'ok' : 'empty', ts: tsG, data: rawG || '' })).setMimeType(ContentService.MimeType.JSON);
  }
  if (action === 'migrarDocxParaTxt') {
    return migrarCifrasDocxParaTxtNoDrive();
  }
  if (action === 'obterTextoCifra') {
    var fId = (e && e.parameter && e.parameter.fileId) ? e.parameter.fileId : '';
    var mNome = (e && e.parameter && e.parameter.musica) ? e.parameter.musica : '';
    return obterTextoPuroDaCifraDrive(fId, mNome);
  }
  if (action === 'obterPdfsRepertorio') {
    var itensParam = e.parameter.itens ? JSON.parse(e.parameter.itens) : [];
    return obterPdfsBase64DoDrive(itensParam);
  }

  if (action === 'listarPastasVs') {
    return listarPastasVsDoDrive();
  }
  
  if (action === 'listarEstilosGdrum') {
    return listarEstilosGdrumDoDrive();
  }

  if (action === 'listarEscalas') {
    return listarEscalasPlanilha();
  }

  if (action === 'listarMedleys') {
    return listarMedleysDoDrive();
  }
  if (action === 'obterAutomacaoMusica') {
    var fRefAuto = (e && e.parameter && e.parameter.folderRef) ? e.parameter.folderRef : '';
    var mAuto = (e && e.parameter && e.parameter.musica) ? e.parameter.musica : '';
    return obterAutomacaoMusicaDrive(fRefAuto, mAuto);
  }
  if (action === 'listarPartituras') {
    return listarPartiturasDoDrive();
  }
  if (action === 'obterPartituraBase64') {
    var pRef = (e && e.parameter && e.parameter.fileId) ? e.parameter.fileId : '';
    return obterPartituraBase64DoDrive(pRef);
  }
  if (action === 'listarFundosProjecao') {
    return listarFundosProjecaoDoDrive();
  }
  if (action === 'obterDadosEnsaioEquipe') {
    return obterDadosEnsaioEquipePlanilha();
  }
  if (action === 'listarPacksPads') {
    var customFolder = (e && e.parameter && e.parameter.folderId) ? e.parameter.folderId : '';
    return listarPacksPadsDoDrive(customFolder);
  }
  if (action === 'obterVozGuiaTts') {
    var textoVoz = (e && e.parameter && e.parameter.texto) ? e.parameter.texto : '';
    return gerarAudioTtsPortuguesBase64(textoVoz);
  }
  if (action === 'listarFaixasVs') {
    var folderRef = (e && e.parameter && e.parameter.folderRef) ? e.parameter.folderRef : '';
    return listarFaixasDaPastaVs(folderRef);
  }

  if (action === 'obterAudioVsBase64') {
    var audioRef = (e && e.parameter && e.parameter.audioRef) ? e.parameter.audioRef : '';
    return obterAudioVsBase64(audioRef);
  }

  if (e && e.parameter && e.parameter.payload) {
    return processarGravacao(JSON.parse(e.parameter.payload));
  }

  if (action === 'listarPedidosFormulario') {
    return listarPedidosDoFormulario();
  }

  return lerDadosPlanilha();
}

function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);
    return processarGravacao(payload);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function extrairIdDaPasta(input) {
  if (!input) return '';
  var str = String(input).trim();
  if (str.indexOf('COLE_AQUI') !== -1) return '';
  var mFolder = str.match(/\/folders\/([a-zA-Z0-9_-]{15,})/);
  if (mFolder && mFolder[1]) return mFolder[1];
  var mId = str.match(/^[a-zA-Z0-9_-]{15,}$/);
  if (mId) return str;
  return '';
}

function obterPastaDeCifras() {
  var folderId = extrairIdDaPasta(PASTA_CIFRAS_LINK_OPCIONAL);
  if (folderId) {
    try { return DriveApp.getFolderById(folderId); } catch (e) {}
  }
  try {
    var folders = DriveApp.getFoldersByName(NOME_PASTA_CIFRAS);
    if (folders.hasNext()) return folders.next();
  } catch (e) {}
  return null;
}

function obterPastaDeVs() {
  var folderId = extrairIdDaPasta(PASTA_VS_LINK);
  if (folderId) {
    try { return DriveApp.getFolderById(folderId); } catch (e) {}
  }
  try {
    var folders = DriveApp.getFoldersByName(NOME_PASTA_VS);
    if (folders.hasNext()) return folders.next();
  } catch (e) {}
  return null;
}

// ============================================================================
// FUNÇÕES DA ABA VS / ESTUDO (MULTITRACKS + SUPORTE REAPER .RPP)
// ============================================================================
function listarPastasVsDoDrive() {
  try {
    var pastaRaizVs = obterPastaDeVs();
    if (!pastaRaizVs) {
      return ContentService
        .createTextOutput(JSON.stringify({
          status: 'error',
          message: 'Pasta de VS não encontrada. Verifique o link em PASTA_VS_LINK no Codigo.gs.'
        }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var subpastas = pastaRaizVs.getFolders();
    var lista = [];

    while (subpastas.hasNext()) {
      var sub = subpastas.next();
      var subName = sub.getName();
      if (/^_?medleys$/i.test(String(subName || '').trim())) continue;
      lista.push({
        folderRef: sub.getId(),
        nome: subName,
        url: sub.getUrl()
      });
    }

    lista.sort(function(a, b) {
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });

    return ContentService
      .createTextOutput(JSON.stringify({
        status: 'ok',
        total: lista.length,
        pastas: lista
      }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function classificarInstrumentoPorNome(nomeArquivo) {
  var n = String(nomeArquivo || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ');
  if (/\.(mid|midi)$/i.test(nomeArquivo) || /\b(midi|holyrics|automacao|slide|slides)\b/.test(n)) return { categoria: 'Automação MIDI', icone: 'fa-wand-magic-sparkles', cor: 'cyan' };
  if (/\b(click|metronome|metronomo)\b/.test(n)) return { categoria: 'Click', icone: 'fa-stopwatch', cor: 'rose' };
  if (/\b(guia|guide|cue|cues)\b/.test(n)) return { categoria: 'Guia', icone: 'fa-microphone-lines', cor: 'amber' };
  if (/\b(bateria|drum|drums|kick|snare|perc|percussao|hi\s*hat|hihat|cymbal|cymbals|prato|tom|toms|tons|other\s*kit)\b/.test(n)) return { categoria: 'Bateria / Perc', icone: 'fa-drum', cor: 'orange' };
  if (/\b(baixo|bass|synth\s*bass)\b/.test(n)) return { categoria: 'Baixo', icone: 'fa-guitar', cor: 'emerald' };
  if (/\b(violao|acoustic|ag|acustico)\b/.test(n)) return { categoria: 'Violão', icone: 'fa-guitar', cor: 'teal' };
  if (/\b(electric\s*guitar|guitarra|guitar|eg|eg1|eg2|eg3|gt|gtr)\b/.test(n)) return { categoria: 'Guitarra', icone: 'fa-bolt', cor: 'indigo' };
  if (/\b(teclado|keys|piano|pad|pads|synth|strings|winds|organ|rhodes|wurli)\b/.test(n)) return { categoria: 'Teclado / Keys', icone: 'fa-keyboard', cor: 'purple' };
  if (/\b(loop|fx|efeito|sub|other|others)\b/.test(n)) return { categoria: 'Loop / FX', icone: 'fa-wave-square', cor: 'cyan' };
  if (/\b(background\s*vocals|voz|vocal|vocals|back|backing|coro|choir|bgv)\b/.test(n)) return { categoria: 'Vocais / Back', icone: 'fa-users', cor: 'pink' };
  return { categoria: 'Instrumento', icone: 'fa-music', cor: 'slate' };
}

function obterSourceTypeReaper(ext) {
  if (ext === 'mid' || ext === 'midi') return 'MIDI';
  if (ext === 'm4a' || ext === 'mp4' || ext === 'aac') return 'VIDEO';
  if (ext === 'wav') return 'WAVE';
  if (ext === 'flac') return 'FLAC';
  if (ext === 'ogg') return 'VORBIS';
  return 'MP3';
}

function listarFaixasDaPastaVs(folderRef) {
  try {
    if (!folderRef) throw new Error('Pasta da música não informada.');
    var folder = DriveApp.getFolderById(folderRef);
    var files = folder.getFiles();
    var faixas = [];
    var outrosArquivos = [];

    while (files.hasNext()) {
      var file = files.next();
      var nome = file.getName();
      var mime = String(file.getMimeType() || '').toLowerCase();
      var matchExt = nome.match(/\.([a-zA-Z0-9]+)$/);
      var ext = matchExt ? matchExt[1].toLowerCase() : '';
      var ehAudioOuMidi = mime.indexOf('audio') !== -1 || mime.indexOf('midi') !== -1 || /\.(mp3|wav|m4a|ogg|aac|flac|mid|midi)$/i.test(nome);

      if (!ehAudioOuMidi) {
        outrosArquivos.push({
          audioRef: file.getId(),
          nomeArquivo: nome,
          extensao: ext || (mime === 'application/vnd.google-apps.document' ? 'pdf' : ''),
          mimeType: mime || 'application/octet-stream',
          tamanhoMb: Math.round((file.getSize() / (1024 * 1024)) * 100) / 100
        });
        continue;
      }

      if (!ext) ext = 'mp3';
      var ehMidi = (ext === 'mid' || ext === 'midi');
      var nomeLimpo = nome.replace(/\.(mp3|wav|m4a|ogg|aac|flac|mid|midi)$/i, '');
      var meta = classificarInstrumentoPorNome(nome);

      faixas.push({
        audioRef: file.getId(),
        nomeArquivo: nome,
        nomeFaixa: nomeLimpo,
        extensao: ext,
        isMidi: ehMidi,
        reaperSourceType: obterSourceTypeReaper(ext),
        categoria: meta.categoria,
        icone: meta.icone,
        cor: meta.cor,
        tamanhoMb: Math.round((file.getSize() / (1024 * 1024)) * 100) / 100,
        mimeType: ehMidi ? 'audio/midi' : (mime || 'audio/mpeg'),
        viewUrl: 'https://drive.google.com/file/d/' + file.getId() + '/view',
        previewUrl: 'https://drive.google.com/file/d/' + file.getId() + '/preview'
      });
    }

    var ordemPrioridade = { 'Automação MIDI': 0, 'Click': 1, 'Guia': 2, 'Bateria / Perc': 3, 'Baixo': 4, 'Violão': 5, 'Guitarra': 6, 'Teclado / Keys': 7, 'Loop / FX': 8, 'Vocais / Back': 9, 'Instrumento': 10 };
    faixas.sort(function(a, b) {
      var pa = ordemPrioridade[a.categoria] !== undefined ? ordemPrioridade[a.categoria] : 99;
      var pb = ordemPrioridade[b.categoria] !== undefined ? ordemPrioridade[b.categoria] : 99;
      if (pa !== pb) return pa - pb;
      return a.nomeFaixa.localeCompare(b.nomeFaixa, 'pt-BR');
    });

    outrosArquivos.sort(function(a, b) {
      return a.nomeArquivo.localeCompare(b.nomeArquivo, 'pt-BR');
    });

    return ContentService
      .createTextOutput(JSON.stringify({
        status: 'ok',
        musica: folder.getName(),
        folderUrl: folder.getUrl(),
        faixas: faixas,
        outrosArquivos: outrosArquivos
      }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function obterAudioVsBase64(audioRef) {
  try {
    if (!audioRef) throw new Error('Arquivo não informado.');
    var file = DriveApp.getFileById(audioRef);
    var sizeMb = file.getSize() / (1024 * 1024);
    if (sizeMb > 38) {
      return ContentService
        .createTextOutput(JSON.stringify({
          status: 'error',
          message: 'Arquivo muito grande (' + Math.round(sizeMb) + ' MB). Limite de transferência direta: 38 MB.'
        }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var nomeOriginal = file.getName();
    var mime = file.getMimeType() || 'application/octet-stream';
    var bytes;

    if (mime === MimeType.GOOGLE_DOCS || mime === 'application/vnd.google-apps.document') {
      var pdfBlob = file.getAs(MimeType.PDF);
      bytes = pdfBlob.getBytes();
      mime = 'application/pdf';
      if (!/\.pdf$/i.test(nomeOriginal)) nomeOriginal += '.pdf';
    } else if (mime === MimeType.GOOGLE_SHEETS || mime === 'application/vnd.google-apps.spreadsheet') {
      var xlsBlob = file.getAs(MimeType.PDF);
      bytes = xlsBlob.getBytes();
      mime = 'application/pdf';
      if (!/\.pdf$/i.test(nomeOriginal)) nomeOriginal += '.pdf';
    } else {
      if (/\.(mid|midi)$/i.test(nomeOriginal)) mime = 'audio/midi';
      else if (/\.wav$/i.test(nomeOriginal)) mime = 'audio/wav';
      else if (/\.m4a$/i.test(nomeOriginal)) mime = 'audio/mp4';
      else if (/\.mp3$/i.test(nomeOriginal)) mime = 'audio/mpeg';
      else if (/\.ogg$/i.test(nomeOriginal)) mime = 'audio/ogg';
      else if (/\.aac$/i.test(nomeOriginal)) mime = 'audio/aac';
      else if (/\.txt$/i.test(nomeOriginal)) mime = 'text/plain;charset=utf-8';
      else if (/\.pdf$/i.test(nomeOriginal)) mime = 'application/pdf';
      bytes = file.getBlob().getBytes();
    }

    var base64 = Utilities.base64Encode(bytes);
    return ContentService
      .createTextOutput(JSON.stringify({
        status: 'ok',
        audioRef: audioRef,
        nomeArquivo: nomeOriginal,
        mimeType: mime,
        base64: base64
      }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
// ============================================================================
// FUNÇÕES DO CATÁLOGO DE MÚSICAS, REPERTÓRIOS E CIFRAS
// ============================================================================
function normalizarTexto(str) {
  if (!str) return '';
  return String(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\.(pdf|docx|doc|txt|png|jpg|jpeg)$/i, '')
    .replace(/[^a-z0-9]/g, '');
}

function extrairNumeroHino(str) {
  if (!str) return '';
  var m1 = String(str).match(/^\s*\((\d+[a-z]?)\)/i);
  if (m1 && m1[1]) return m1[1].toLowerCase();
  var m2 = String(str).match(/^\s*(\d{1,3}[a-z]?)\s*[-–—]/i);
  if (m2 && m2[1]) return m2[1].toLowerCase();
  return '';
}

function removerPrefixoHino(str) {
  if (!str) return '';
  return String(str)
    .replace(/^\s*\(\d+[a-z]?\)\s*[-–—]?\s*/i, '')
    .replace(/^\s*\d{1,3}[a-z]?\s*[-–—]\s*/i, '');
}

function extrairIdDeArquivoDireto(url) {
  if (!url) return '';
  var u = String(url).trim();
  if (u.indexOf('http') !== 0) return '';
  if (u.indexOf('/spreadsheets/') !== -1) return '';
  if (u.indexOf('/folders/') !== -1) return '';
  if (u.indexOf('#gid=') !== -1) return '';

  var m1 = u.match(/\/(?:file|document)\/d\/([a-zA-Z0-9_-]{20,})/);
  if (m1 && m1[1]) return m1[1];
  return '';
}

function mapearArquivosDaPastaDoxa() {
  var listaArquivos = [];
  var mapaExato = {};
  var mapaPorHino = {};
  var pastaRaiz = obterPastaDeCifras();
  var folderUrl = pastaRaiz ? pastaRaiz.getUrl() : '';
  var logoUrl = '';

  if (pastaRaiz) {
    var resultLogo = indexarPastaRecursivo(pastaRaiz, listaArquivos, mapaExato, mapaPorHino, 0);
    if (resultLogo) logoUrl = resultLogo;
  }

  return {
    lista: listaArquivos,
    porNome: mapaExato,
    porHino: mapaPorHino,
    folderUrl: folderUrl,
    logoUrl: logoUrl
  };
}

function indexarPastaRecursivo(folder, listaArquivos, mapaExato, mapaPorHino, nivel) {
  if (nivel > 2) return '';
  var logoEncontrada = '';
  var files = folder.getFiles();

  while (files.hasNext()) {
    var file = files.next();
    var mime = file.getMimeType();
    var nome = file.getName();

    if (/^logo\.(png|jpg|jpeg|svg|webp)$/i.test(nome.trim())) {
      logoEncontrada = 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1000';
      continue;
    }

    if (mime === MimeType.GOOGLE_SHEETS || mime === MimeType.GOOGLE_SLIDES) continue;
    if (/^_temp_doxa_pdf_/i.test(nome)) continue;
    if (/\bletra(s)?\b/i.test(nome) && !/\bcifra\b/i.test(nome)) continue;

    var fileId = file.getId();
    var isPdf = (mime === MimeType.PDF || mime === 'application/pdf');
    var isTxt = (mime === MimeType.PLAIN_TEXT || mime === 'text/plain' || /\.txt$/i.test(nome));
    var info = {
      id: fileId,
      name: nome,
      url: 'https://drive.google.com/file/d/' + fileId + '/view',
      previewUrl: 'https://drive.google.com/file/d/' + fileId + '/preview',
      mimeType: mime,
      isPdf: isPdf,
      isTxt: isTxt,
      normCompleto: normalizarTexto(nome),
      normSemHino: normalizarTexto(removerPrefixoHino(nome)),
      numHino: extrairNumeroHino(nome),
      fileObj: file
    };

    listaArquivos.push(info);

    // Prioridade: .TXT > .PDF > DOCX/Outros
    function deveSubstituirMapa(atual, novo) {
      if (!atual) return true;
      if (novo.isTxt && !atual.isTxt) return true;
      if (novo.isPdf && !atual.isTxt && !atual.isPdf) return true;
      return false;
    }

    if (info.normCompleto && deveSubstituirMapa(mapaExato[info.normCompleto], info)) {
      mapaExato[info.normCompleto] = info;
    }
    if (info.normSemHino && deveSubstituirMapa(mapaExato[info.normSemHino], info)) {
      mapaExato[info.normSemHino] = info;
    }
    if (info.numHino && deveSubstituirMapa(mapaPorHino[info.numHino], info)) {
      mapaPorHino[info.numHino] = info;
    }
  }

  var subs = folder.getFolders();
  while (subs.hasNext()) {
    var sub = subs.next();
    if (/\bletra(s)?\b/i.test(sub.getName())) continue;
    var subLogo = indexarPastaRecursivo(sub, listaArquivos, mapaExato, mapaPorHino, nivel + 1);
    if (!logoEncontrada && subLogo) logoEncontrada = subLogo;
  }

  return logoEncontrada;
}

function encontrarArquivoCifra(mapaDrive, nomeMusica, nomeColunaCifra, nomeAutor) {
  if (!mapaDrive || !mapaDrive.lista || mapaDrive.lista.length === 0) return null;
  var porNome = mapaDrive.porNome;
  var porHino = mapaDrive.porHino;
  var lista = mapaDrive.lista;

  var cColuna = normalizarTexto(nomeColunaCifra && nomeColunaCifra !== '#REF!' ? nomeColunaCifra : '');
  var cMusicaAutor = nomeAutor ? normalizarTexto(nomeMusica + ' ' + nomeAutor) : '';
  var cMusica = normalizarTexto(nomeMusica);
  var cSemHino = normalizarTexto(removerPrefixoHino(nomeMusica));

  if (cColuna && porNome[cColuna]) return porNome[cColuna];
  if (cMusicaAutor && porNome[cMusicaAutor]) return porNome[cMusicaAutor];
  if (cMusica && porNome[cMusica]) return porNome[cMusica];
  if (cSemHino && porNome[cSemHino]) return porNome[cSemHino];

  var numHino = extrairNumeroHino(nomeMusica) || extrairNumeroHino(nomeColunaCifra);
  if (numHino && porHino[numHino]) return porHino[numHino];

  var alvo = cSemHino || cMusica;
  if (!alvo) return null;
  var alvoEhMedley = alvo.indexOf('medley') === 0;

  for (var i = 0; i < lista.length; i++) {
    var arq = lista[i];
    var arqEhMedley = arq.normCompleto.indexOf('medley') === 0;
    if (alvoEhMedley !== arqEhMedley) continue;
    if (alvo.length >= 6 && arq.normSemHino.length >= 6) {
      var minL = Math.min(alvo.length, arq.normSemHino.length);
      var maxL = Math.max(alvo.length, arq.normSemHino.length);
      if ((minL / maxL) >= 0.72 && (arq.normSemHino.indexOf(alvo) === 0 || alvo.indexOf(arq.normSemHino) === 0)) {
        return arq;
      }
    }
  }

  return null;
}

function buscarMusicaNoCatalogo(nomeMusicaRep, autorRep, songs, catalogoComposto, catalogoExato, catalogoSemHino, catalogoPorHino) {
  if (!nomeMusicaRep) return null;
  var chaveExata = normalizarTexto(nomeMusicaRep);
  var chaveAutor = normalizarTexto(autorRep && autorRep !== '#REF!' ? autorRep : '');

  if (chaveExata && chaveAutor && catalogoComposto[chaveExata + '__' + chaveAutor]) {
    return catalogoComposto[chaveExata + '__' + chaveAutor];
  }

  if (chaveExata && catalogoExato[chaveExata]) return catalogoExato[chaveExata];

  var numH = extrairNumeroHino(nomeMusicaRep);
  if (numH && catalogoPorHino['hino_' + numH]) return catalogoPorHino['hino_' + numH];

  var chaveSemHino = normalizarTexto(removerPrefixoHino(nomeMusicaRep));
  if (chaveSemHino && catalogoSemHino[chaveSemHino]) return catalogoSemHino[chaveSemHino];

  var buscaMedley = chaveExata.indexOf('medley') === 0;
  for (var i = 0; i < songs.length; i++) {
    var s = songs[i];
    var sk = normalizarTexto(s.musica);
    var sEhMedley = sk.indexOf('medley') === 0;
    if (buscaMedley !== sEhMedley) continue;
    if (chaveExata.length >= 6 && sk.length >= 6) {
      var minLen = Math.min(chaveExata.length, sk.length);
      var maxLen = Math.max(chaveExata.length, sk.length);
      if ((minLen / maxLen) >= 0.72 && (sk.indexOf(chaveExata) === 0 || chaveExata.indexOf(sk) === 0)) {
        return s;
      }
    }
  }

  return null;
}

function lerConstantesAbaDados(ss) {
  var constantes = {
    categorias: [],
    dificuldades: ['Baixa', 'Média', 'Alta'],
    momentos: ['Prelúdio', 'Adoração', 'Iluminação', 'Confissão', 'Ceia', 'Ofertório', 'Participação Especial', 'Pós Oração', 'Envio'],
    cantores: []
  };

  var sheetDados = ss.getSheetByName('Dados');
  if (!sheetDados) return constantes;

  var rows = sheetDados.getDataRange().getDisplayValues();
  var lendoCantores = false;

  for (var i = 0; i < rows.length; i++) {
    var colB = String(rows[i][1] || '').trim();
    var colC = String(rows[i][2] || '').trim();
    var colD = String(rows[i][3] || '').trim();

    if (colB.toLowerCase() === 'cantor') { lendoCantores = true; continue; }
    if (colB.toLowerCase() === 'categoria') { lendoCantores = false; continue; }

    if (lendoCantores) {
      if (colB && constantes.cantores.indexOf(colB) === -1) constantes.cantores.push(colB);
    } else {
      if (colB && constantes.categorias.indexOf(colB) === -1) constantes.categorias.push(colB);
      if (colC && colC.toLowerCase() !== 'dificuldade' && colC.toLowerCase() !== 'quantidade de músicas por cantor' && isNaN(Number(colC))) {
        if (constantes.dificuldades.indexOf(colC) === -1) constantes.dificuldades.push(colC);
      }
      if (colD && colD.toLowerCase() !== 'momento litúrgico') {
        if (constantes.momentos.indexOf(colD) === -1) constantes.momentos.push(colD);
      }
    }
  }
  return constantes;
}

function lerDadosPlanilha() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheetMusicas = ss.getSheetByName('Banco de Músicas');
  var sheetRep = ss.getSheetByName('Repertório');
  var mapaDrive = mapearArquivosDaPastaDoxa();
  var constantes = lerConstantesAbaDados(ss);

  var songs = [];
  var catalogoComposto = {};
  var catalogoExato = {};
  var catalogoSemHino = {};
  var catalogoPorHino = {};

  if (sheetMusicas) {
    var range = sheetMusicas.getDataRange();
    var rows = range.getDisplayValues();
    var richRows = range.getRichTextValues();

    var startRow = 1;
    for (var h = 0; h < Math.min(10, rows.length); h++) {
      if (rows[h].indexOf('Música') !== -1 || rows[h].indexOf('Musica') !== -1) {
        startRow = h + 1;
        break;
      }
    }

    for (var i = startRow; i < rows.length; i++) {
      var r = rows[i];
      var rich = richRows[i];
      var nomeMusica = String(r[1] || '').trim();
      if (!nomeMusica || nomeMusica === '#REF!') continue;
      var nomeAutor = String(r[2] || '').replace('#REF!', '').trim();

      var linkAudio = String(r[8] || '').indexOf('http') === 0 ? String(r[8]).trim() : '';
      if (!linkAudio && rich[8] && rich[8].getLinkUrl()) linkAudio = rich[8].getLinkUrl();
      if (!linkAudio && rich[9] && rich[9].getLinkUrl()) linkAudio = rich[9].getLinkUrl();

      var linkCifraClub = String(r[10] || '').indexOf('http') === 0 ? String(r[10]).trim() : '';
      if (!linkCifraClub && rich[10] && rich[10].getLinkUrl()) linkCifraClub = rich[10].getLinkUrl();
      if (!linkCifraClub && rich[11] && rich[11].getLinkUrl()) linkCifraClub = rich[11].getLinkUrl();

      var linkLetra = '';
      if (r.length > 13 && String(r[13] || '').indexOf('http') === 0) linkLetra = String(r[13]).trim();
      if (!linkLetra && rich.length > 13 && rich[13] && rich[13].getLinkUrl()) linkLetra = rich[13].getLinkUrl();
      if (!linkLetra && r.length > 14 && String(r[14] || '').indexOf('http') === 0) linkLetra = String(r[14]).trim();
      if (!linkLetra && rich.length > 14 && rich[14] && rich[14].getLinkUrl()) linkLetra = rich[14].getLinkUrl();

      var urlRichM = (rich[12] && rich[12].getLinkUrl()) ? rich[12].getLinkUrl() : '';
      var fileId = extrairIdDeArquivoDireto(urlRichM) || extrairIdDeArquivoDireto(r[12]);

      if (!fileId) {
        var arqDrive = encontrarArquivoCifra(mapaDrive, nomeMusica, r[12], nomeAutor);
        if (arqDrive) fileId = arqDrive.id;
      }

      var linkCifraDoxa = fileId ? ('https://drive.google.com/file/d/' + fileId + '/view') : (mapaDrive.folderUrl || '');
      var linkCifraPreview = fileId ? ('https://drive.google.com/file/d/' + fileId + '/preview') : '';

      var songObj = {
        id: i + 1,
        vezes: parseInt(r[0], 10) || 0,
        musica: nomeMusica,
        autor: nomeAutor,
        tom: String(r[3] || '').replace('#REF!', '').trim(),
        tempo: String(r[4] || '').replace('#REF!', '').trim(),
        categoria: String(r[5] || '').replace('#REF!', '').trim(),
        dificuldade: String(r[6] || '').replace('#REF!', '').trim(),
        ref: String(r[7] || '').replace('#REF!', '').trim(),
        audio: linkAudio,
        cifra: linkCifraClub,
        letra: linkLetra,
        fileId: fileId,
        cifraDoxa: linkCifraDoxa,
        cifraPreview: linkCifraPreview
      };

      songs.push(songObj);

      var kExata = normalizarTexto(nomeMusica);
      var kAutor = normalizarTexto(nomeAutor);
      if (kExata && kAutor) catalogoComposto[kExata + '__' + kAutor] = songObj;
      if (kExata && !catalogoExato[kExata]) catalogoExato[kExata] = songObj;

      var kSemHino = normalizarTexto(removerPrefixoHino(nomeMusica));
      if (kSemHino && !catalogoSemHino[kSemHino]) catalogoSemHino[kSemHino] = songObj;

      var numH = extrairNumeroHino(nomeMusica);
      if (numH) catalogoPorHino['hino_' + numH] = songObj;
    }
  }

  var repMap = {};
  if (sheetRep) {
    var repRows = sheetRep.getDataRange().getDisplayValues();

    for (var j = 1; j < repRows.length; j++) {
      var rr = repRows[j];
      var musicaRep = String(rr[4] || '').trim();
      if (!rr[0] && !musicaRep) continue;

      var dia = String(rr[0] || '').trim();
      var tema = String(rr[1] || '').trim();
      var culto = String(rr[2] || 'Domingo').trim();
      var autorNaLinhaRep = String(rr[5] || '').replace('#REF!', '').trim();
      var key = dia + '__' + tema + '__' + culto;

      if (!repMap[key]) {
        repMap[key] = {
          id: j + 1000,
          dia: dia,
          tema: tema,
          culto: culto,
          itens: []
        };
      }

      var musicaCatalogo = buscarMusicaNoCatalogo(
        musicaRep,
        autorNaLinhaRep,
        songs,
        catalogoComposto,
        catalogoExato,
        catalogoSemHino,
        catalogoPorHino
      );

      var fileIdRep = musicaCatalogo ? musicaCatalogo.fileId : '';
      if (!fileIdRep) {
        var arqRep = encontrarArquivoCifra(mapaDrive, musicaRep, rr[9], autorNaLinhaRep);
        if (arqRep) fileIdRep = arqRep.id;
      }

      repMap[key].itens.push({
        momento: String(rr[3] || '').trim(),
        musica: musicaCatalogo ? musicaCatalogo.musica : musicaRep,
        autor: (musicaCatalogo && musicaCatalogo.autor) ? musicaCatalogo.autor : autorNaLinhaRep,
        tom: (musicaCatalogo && musicaCatalogo.tom) ? musicaCatalogo.tom : String(rr[6] || '').replace('#REF!', '').trim(),
        tempo: musicaCatalogo ? musicaCatalogo.tempo : '',
        categoria: musicaCatalogo ? musicaCatalogo.categoria : '',
        dificuldade: musicaCatalogo ? musicaCatalogo.dificuldade : '',
        vezes: musicaCatalogo ? musicaCatalogo.vezes : 0,
        ref: (musicaCatalogo && musicaCatalogo.ref) ? musicaCatalogo.ref : String(rr[7] || '').replace('#REF!', '').trim(),
        audio: musicaCatalogo ? musicaCatalogo.audio : '',
        cifra: musicaCatalogo ? musicaCatalogo.cifra : '',
        audio: musicaCatalogo ? musicaCatalogo.audio : '',
        cifra: musicaCatalogo ? musicaCatalogo.cifra : '',
        letra: musicaCatalogo ? musicaCatalogo.letra : '',
        fileId: fileIdRep,
        fileId: fileIdRep,
        cifraDoxa: fileIdRep ? ('https://drive.google.com/file/d/' + fileIdRep + '/view') : (mapaDrive.folderUrl || ''),
        cifraPreview: fileIdRep ? ('https://drive.google.com/file/d/' + fileIdRep + '/preview') : ''
      });
    }
  }

  songs.sort(function(a, b) {
    return String(a.musica || '').trim().localeCompare(String(b.musica || '').trim(), 'pt-BR', { sensitivity: 'base' });
  });
  var repertorios = Object.keys(repMap).map(function(k) { return repMap[k]; }).reverse();

  return ContentService
    .createTextOutput(JSON.stringify({
      status: 'ok',
      totalSongs: songs.length,
      folderUrl: mapaDrive.folderUrl || '',
      logoUrl: mapaDrive.logoUrl || '',
      constantes: constantes,
      songs: songs,
      repertorios: repertorios
    }))
    .setMimeType(ContentService.MimeType.JSON);
}

function converterArquivoParaResultadoPdf(fileObj) {
  var mime = fileObj.getMimeType();
  var fileName = fileObj.getName();

  if (mime === MimeType.PDF || mime === 'application/pdf') {
    return {
      encontrado: true,
      tipo: 'pdf',
      pdfBase64: Utilities.base64Encode(fileObj.getBlob().getBytes())
    };
  }

  if (mime === MimeType.GOOGLE_DOCS || mime === 'application/vnd.google-apps.document') {
    var blobDoc = fileObj.getAs(MimeType.PDF);
    return {
      encontrado: true,
      tipo: 'pdf',
      pdfBase64: Utilities.base64Encode(blobDoc.getBytes())
    };
  }

  var tempId = '';
  try {
    var docxBlob = fileObj.getBlob().setContentType('application/vnd.openxmlformats-officedocument.wordprocessingml.document');

    if (typeof Drive !== 'undefined' && Drive.Files) {
      if (typeof Drive.Files.create === 'function') {
        var created = Drive.Files.create(
          { name: '_temp_doxa_pdf_' + fileName, mimeType: 'application/vnd.google-apps.document' },
          docxBlob,
          { supportsAllDrives: true }
        );
        tempId = created.id;
      } else if (typeof Drive.Files.insert === 'function') {
        var inserted = Drive.Files.insert(
          { title: '_temp_doxa_pdf_' + fileName, mimeType: 'application/vnd.google-apps.document' },
          docxBlob,
          { convert: true, supportsAllDrives: true }
        );
        tempId = inserted.id;
      }
    }

    if (tempId) {
      var tempDoc = DriveApp.getFileById(tempId);
      var pdfBlob = tempDoc.getAs(MimeType.PDF);
      var base64Data = Utilities.base64Encode(pdfBlob.getBytes());

      try { Drive.Files.remove(tempId); } catch (e) { tempDoc.setTrashed(true); }

      return {
        encontrado: true,
        tipo: 'pdf',
        pdfBase64: base64Data
      };
    }
  } catch (errDrive) {
    if (tempId) {
      try { DriveApp.getFileById(tempId).setTrashed(true); } catch (e2) {}
    }
  }

  return {
    encontrado: false,
    motivo: 'Certifique-se de que o serviço Drive API está ativo na barra lateral esquerda do Apps Script.'
  };
}

function obterPdfsBase64DoDrive(itensRepertorio) {
  var mapaDrive = null;
  var arquivos = [];

  for (var i = 0; i < itensRepertorio.length; i++) {
    var item = itensRepertorio[i];
    var nomeMusica = item.musica || '';
    var nomeAutor = item.autor || '';
    var fileId = item.fileId || extrairIdDeArquivoDireto(item.cifraDoxa || '');
    var fileObj = null;

    if (fileId) {
      try { fileObj = DriveApp.getFileById(fileId); } catch (e) {}
    }

    if (!fileObj) {
      if (!mapaDrive) mapaDrive = mapearArquivosDaPastaDoxa();
      var info = encontrarArquivoCifra(mapaDrive, nomeMusica, nomeMusica, nomeAutor);
      if (info && info.fileObj) fileObj = info.fileObj;
    }

    if (!fileObj) {
      arquivos.push({ musica: nomeMusica, encontrado: false, motivo: 'Ficheiro não localizado na pasta Cifras' });
      continue;
    }

    var resConversao = converterArquivoParaResultadoPdf(fileObj);
    resConversao.musica = nomeMusica;
    arquivos.push(resConversao);
  }

  return ContentService
    .createTextOutput(JSON.stringify({ status: 'ok', arquivos: arquivos }))
    .setMimeType(ContentService.MimeType.JSON);
}

function processarGravacao(payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (payload.action === 'salvarEscala') {
    return salvarEscalaPlanilha(payload.escala);
  }
  if (payload.action === 'excluirEscala') {
    return excluirEscalaPlanilha(payload.id);
  }
  if (payload.action === 'salvarMedleyDrive') {
    return salvarMedleyNoDrive(payload);
  }
  if (payload.action === 'excluirMedleyDrive') {
    return excluirMedleyNoDrive(payload);
  }
  if (payload.action === 'salvarAutomacaoMusicaDrive') {
    return salvarAutomacaoMusicaNoDrive(payload);
  }
  if (payload.action === 'uploadGdrumAudio') {
    return salvarAudioGdrumNoDrive(payload);
  }
  if (payload.action === 'salvarCifraTxtDrive') {
    return salvarCifraTxtNoDrive(payload);
  }
  if (payload.action === 'uploadFundoProjecao') {
    return salvarFundoProjecaoNoDrive(payload);
  }
  if (payload.action === 'salvarEnsaioPlanilha') {
    return salvarEnsaioNaPlanilha(ss, payload);
  }
  if (payload.action === 'salvarIntegrantePlanilha') {
    return salvarIntegranteNaPlanilha(ss, payload);
  }
  if (payload.action === 'excluirIntegrantePlanilha') {
    return excluirIntegranteNaPlanilha(ss, payload);
  }
  if (payload.action === 'salvarIndisponibilidadePlanilha') {
    return salvarIndisponibilidadeNaPlanilha(ss, payload);
  }
  if (payload.action === 'excluirIndisponibilidadePlanilha') {
    return excluirIndisponibilidadeNaPlanilha(ss, payload);
  }
  if (payload.action === 'saveSong') {
    var sheet = ss.getSheetByName('Banco de Músicas');
    var s = payload.song;
    var origMusica = String(payload.originalMusica || '').trim().toLowerCase();
    var origAutor = String(payload.originalAutor || '').trim().toLowerCase();
    var newMusica = String(s.musica || '').trim().toLowerCase();
    var newAutor = String(s.autor || '').trim().toLowerCase();
    var data = sheet.getDataRange().getValues();
    var rowFound = -1;

    // 1. Procura primeiro pelo nome original (evita duplicar quando renomeia música ou autor!)
    if (origMusica) {
      for (var i = 1; i < data.length; i++) {
        var rMus = String(data[i][1]).trim().toLowerCase();
        var rAut = String(data[i][2]).trim().toLowerCase();
        if (rMus === origMusica && (!origAutor || !rAut || rAut === origAutor)) {
          rowFound = i + 1;
          break;
        }
      }
      if (rowFound < 0) {
        for (var i2 = 1; i2 < data.length; i2++) {
          if (String(data[i2][1]).trim().toLowerCase() === origMusica) {
            rowFound = i2 + 1;
            break;
          }
        }
      }
    }
    // 2. Fallback: procura pelo nome atual
    if (rowFound < 0) {
      for (var j = 1; j < data.length; j++) {
        var mesmaMusica = String(data[j][1]).trim().toLowerCase() === newMusica;
        var mesmoAutor = !newAutor || !data[j][2] || String(data[j][2]).trim().toLowerCase() === newAutor;
        if (mesmaMusica && mesmoAutor) {
          rowFound = j + 1;
          break;
        }
      }
    }
    if (rowFound < 0 && payload.isEdit) {
      for (var k = 1; k < data.length; k++) {
        if (String(data[k][1]).trim().toLowerCase() === newMusica) {
          rowFound = k + 1;
          break;
        }
      }
    }

    var rowValues = [
      Number(s.vezes) || 0,
      s.musica || '',
      s.autor || '',
      s.tom || '',
      s.tempo || '',
      s.categoria || '',
      s.dificuldade || '',
      s.ref || '',
      s.audio || '',
      s.audio ? 'YouTube' : '',
      s.cifra || '',
      s.cifra ? 'Cifra Club' : '',
      s.cifraDoxa || s.musica || '',
      s.letra || ''
    ];

    if (rowFound > 0) {
      sheet.getRange(rowFound, 1, 1, rowValues.length).setValues([rowValues]);
    } else {
      sheet.appendRow(rowValues);
    }
    atualizarRelatorioDados(ss);
  }

  if (payload.action === 'deleteSong') {
    var sheetDel = ss.getSheetByName('Banco de Músicas');
    var dataDel = sheetDel.getDataRange().getValues();
    for (var d = dataDel.length - 1; d >= 1; d--) {
      if (String(dataDel[d][1]).trim().toLowerCase() === String(payload.musica).trim().toLowerCase()) {
        sheetDel.deleteRow(d + 1);
        break;
      }
    }
    atualizarRelatorioDados(ss);
  }

  if (payload.action === 'saveRepertorio') {
    var repSheet = ss.getSheetByName('Repertório');
    var rep = payload.repertorio;
    if (rep && rep.itens && rep.itens.length > 0) {
      rep.itens.forEach(function(it) {
        repSheet.appendRow([
          rep.dia || '',
          rep.tema || '',
          rep.culto || '',
          it.momento || '',
          it.musica || '',
          it.autor || '',
          it.tom || '',
          it.ref || '',
          'YouTube',
          it.musica || '',
          'Cifra Club'
        ]);
      });
    }
  }

  if (payload.action === 'updateRepertorio' || payload.action === 'deleteRepertorio') {
    var repSheetEdit = ss.getSheetByName('Repertório');
    if (repSheetEdit && repSheetEdit.getLastRow() >= 2) {
      var orig = payload.original || payload.repertorio || {};
      var alvoDia = String(orig.dia || '').trim();
      var alvoTema = String(orig.tema || '').trim();
      var alvoCulto = String(orig.culto || 'Domingo').trim();

      var dispRows = repSheetEdit.getDataRange().getDisplayValues();
      var primeiraLinha = -1;

      for (var r = dispRows.length - 1; r >= 1; r--) {
        var rDia = String(dispRows[r][0] || '').trim();
        var rTema = String(dispRows[r][1] || '').trim();
        var rCulto = String(dispRows[r][2] || 'Domingo').trim();

        if (rDia === alvoDia && rTema === alvoTema && rCulto === alvoCulto) {
          primeiraLinha = r + 1;
          repSheetEdit.deleteRow(r + 1);
        }
      }

      if (payload.action === 'updateRepertorio' && payload.repertorio && payload.repertorio.itens && payload.repertorio.itens.length > 0) {
        var repNovo = payload.repertorio;
        var novasLinhas = repNovo.itens.map(function(it) {
          return [
            repNovo.dia || '',
            repNovo.tema || '',
            repNovo.culto || '',
            it.momento || '',
            it.musica || '',
            it.autor || '',
            it.tom || '',
            it.ref || '',
            'YouTube',
            it.musica || '',
            'Cifra Club'
          ];
        });

        if (primeiraLinha > 1 && primeiraLinha <= repSheetEdit.getLastRow()) {
          repSheetEdit.insertRowsBefore(primeiraLinha, novasLinhas.length);
          repSheetEdit.getRange(primeiraLinha, 1, novasLinhas.length, 11).setValues(novasLinhas);
        } else {
          novasLinhas.forEach(function(linha) {
            repSheetEdit.appendRow(linha);
          });
        }
      }
    }
  }

  return ContentService
    .createTextOutput(JSON.stringify({ status: 'ok' }))
    .setMimeType(ContentService.MimeType.JSON);
}

function atualizarRelatorioDados(ss) {
  var sheetDados = ss.getSheetByName('Dados');
  var sheetMusicas = ss.getSheetByName('Banco de Músicas');
  if (!sheetDados || !sheetMusicas) return;

  var rows = sheetMusicas.getDataRange().getDisplayValues();
  var contagemCantor = {};
  for (var i = 1; i < rows.length; i++) {
    var cantor = String(rows[i][2] || '').trim();
    if (cantor && cantor !== 'Autor') {
      contagemCantor[cantor] = (contagemCantor[cantor] || 0) + 1;
    }
  }

  var dadosRows = sheetDados.getDataRange().getDisplayValues();
  for (var r = 0; r < dadosRows.length; r++) {
    var nomeCantor = String(dadosRows[r][1] || '').trim();
    if (contagemCantor.hasOwnProperty(nomeCantor)) {
      sheetDados.getRange(r + 1, 3).setValue(contagemCantor[nomeCantor]);
    }
  }
}

function listarPedidosDoFormulario() {
  try {
    var ss = null;
    if (PLANILHA_PEDIDOS_LINK && PLANILHA_PEDIDOS_LINK.indexOf('http') === 0) {
      ss = SpreadsheetApp.openByUrl(PLANILHA_PEDIDOS_LINK.trim());
    } else {
      ss = SpreadsheetApp.getActiveSpreadsheet();
    }

    var sheet = ss.getSheetByName(NOME_ABA_PEDIDOS) ||
                ss.getSheetByName('Pedidos') ||
                ss.getSheetByName('Form Responses 1') ||
                ss.getSheets()[0];

    var rows = sheet.getDataRange().getDisplayValues();
    var headers = rows.length > 0 ? rows[0] : [];
    var pedidos = [];

    for (var i = rows.length - 1; i >= 1; i--) {
      var r = rows[i];
      if (r.join('').trim() === '') continue;
      pedidos.push({
        id: i,
        valores: r
      });
    }

    return ContentService
      .createTextOutput(JSON.stringify({
        status: 'ok',
        sheetUrl: ss.getUrl(),
        headers: headers,
        pedidos: pedidos
      }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
// ============================================================================
// EXTRATOR DE TEXTO PURO DA CIFRA (PARA MODO CIFRA CLUB & TRANSPOSIÇÃO DE TOM)
// ============================================================================
// ============================================================================
// EXTRATOR DE CIFRA COM DETECÇÃO DE NEGRITO E COR VERMELHA (SEM DOCUMENTAPP)
// ============================================================================
function extrairTextoComMarcacaoDeAcordesHtml(htmlStr) {
  if (!htmlStr) return '';
  var s = String(htmlStr);

  // 1. Identifica classes CSS do Google Docs que têm cor vermelha ou negrito
  var redClasses = {};
  var boldClasses = {};
  var styleBlocks = s.match(/<style[^>]*>([\s\S]*?)<\/style>/gi) || [];
  for (var i = 0; i < styleBlocks.length; i++) {
    var css = styleBlocks[i];
    var ruleRegex = /\.([a-zA-Z0-9_-]+)\s*\{([^}]*)\}/g;
    var m;
    while ((m = ruleRegex.exec(css)) !== null) {
      var cls = m[1];
      var body = m[2].toLowerCase();
      // Detecta tons de vermelho no CSS (ex: #ff0000, #cc0000, #e06666, #990000, rgb(255,0,0))
      if (/color\s*:\s*(#(f|e|d|c|b|a|9|8)[0-9a-f]{1}[0-3][0-9a-f][0-3][0-9a-f]|red|rgb\(\s*(1[89]\d|2\d\d)\s*,\s*[0-6]?\d\s*,\s*[0-6]?\d)/i.test(body)) {
        redClasses[cls] = true;
      }
      if (/font-weight\s*:\s*(bold|700|800|900)/i.test(body)) {
        boldClasses[cls] = true;
      }
    }
  }

  // 2. Marca spans vermelhos/negrito com {{C: ... }} antes de limpar as tags HTML
  s = s.replace(/<(span|b|strong|font)([^>]*)>([\s\S]*?)<\/\1>/gi, function(full, tag, attrs, inner) {
    var a = String(attrs || '');
    var isRedOrBold = /^(b|strong)$/i.test(tag) || /color\s*=\s*["']?(#(f|e|d|c|b|a|9)[0-9a-f]|red)/i.test(a) || /font-weight\s*:\s*(bold|700)/i.test(a) || /color\s*:\s*(#(f|e|d|c|b|a|9)[0-9a-f]{1}[0-3][0-9a-f][0-3][0-9a-f]|red)/i.test(a);

    if (!isRedOrBold) {
      var mCls = a.match(/class\s*=\s*["']([^"']+)["']/i);
      if (mCls && mCls[1]) {
        var classes = mCls[1].split(/\s+/);
        for (var c = 0; c < classes.length; c++) {
          if (redClasses[classes[c]] || boldClasses[classes[c]]) {
            isRedOrBold = true;
            break;
          }
        }
      }
    }

    var cleanInner = inner.replace(/<[^>]+>/g, '');
    if (isRedOrBold && cleanInner.trim().length > 0 && cleanInner.trim().length <= 25) {
      return '{{C:' + cleanInner + '}}';
    }
    return inner;
  });

  // 3. Converte quebras de parágrafo e linha em quebras reais \n
  s = s.replace(/<\/(p|div|h[1-6]|tr|li)>/gi, '\n')
       .replace(/<br\s*\/?>/gi, '\n')
       .replace(/<style[\s\S]*?<\/style>/gi, '')
       .replace(/<head[\s\S]*?<\/head>/gi, '')
       .replace(/<[^>]+>/g, '')
       .replace(/&nbsp;/gi, ' ')
       .replace(/&amp;/gi, '&')
       .replace(/&lt;/gi, '<')
       .replace(/&gt;/gi, '>')
       .replace(/&#39;/g, "'")
       .replace(/&quot;/gi, '"');

  return s.replace(/\n{3,}/g, '\n\n').trim();
}

function obterTextoPuroDaCifraDrive(fileId, nomeMusica) {
  try {
    var fileObj = null;
    // Verifica primeiro se existe um .txt atualizado com o nome da musica na pasta Cifras
    if (nomeMusica) {
      try {
        var pastaC = obterPastaDeCifras();
        if (pastaC) {
          var safeTxt = nomeMusica.replace(/[\\/:*?"<>|]/g, '').trim() + '.txt';
          var itTxt = pastaC.getFilesByName(safeTxt);
          if (itTxt.hasNext()) fileObj = itTxt.next();
        }
      } catch (eTxt) {}
    }
    if (!fileObj && fileId) {
      try { fileObj = DriveApp.getFileById(fileId); } catch (e) {}
    }
    if (!fileObj && nomeMusica) {
      var mapa = mapearArquivosDaPastaDoxa();
      var info = encontrarArquivoCifra(mapa, nomeMusica, nomeMusica, '');
      if (info && info.fileObj) fileObj = info.fileObj;
    }
    if (!fileObj) {
      return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: 'Arquivo não localizado' })).setMimeType(ContentService.MimeType.JSON);
    }

    var mime = String(fileObj.getMimeType() || '').toLowerCase();
    var textoExtraido = '';
    var tempId = '';

    try {
      var targetDocId = '';
      if (mime === MimeType.GOOGLE_DOCS || mime === 'application/vnd.google-apps.document') {
        targetDocId = fileObj.getId();
      } else if (mime.indexOf('text/') === 0) {
        textoExtraido = fileObj.getBlob().getDataAsString('UTF-8');
      } else if (typeof Drive !== 'undefined' && Drive.Files) {
        var blob = fileObj.getBlob();
        if (typeof Drive.Files.create === 'function') {
          var created = Drive.Files.create(
            { name: '_temp_doxa_html_' + Date.now(), mimeType: 'application/vnd.google-apps.document' },
            blob,
            { supportsAllDrives: true }
          );
          tempId = created.id;
        } else if (typeof Drive.Files.insert === 'function') {
          var inserted = Drive.Files.insert(
            { title: '_temp_doxa_html_' + Date.now(), mimeType: 'application/vnd.google-apps.document' },
            blob,
            { convert: true, supportsAllDrives: true }
          );
          tempId = inserted.id;
        }
        targetDocId = tempId;
      }

      if (targetDocId && !textoExtraido) {
        // Exporta como HTML e Texto Puro via Drive API (sem precisar de DocumentApp!)
        var token = ScriptApp.getOAuthToken();
        var respHtml = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + targetDocId + '/export?mimeType=text/html', {
          headers: { Authorization: 'Bearer ' + token },
          muteHttpExceptions: true
        });
        if (respHtml.getResponseCode() === 200) {
          textoExtraido = extrairTextoComMarcacaoDeAcordesHtml(respHtml.getContentText('UTF-8'));
        }
        if (!textoExtraido) {
          var respTxt = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + targetDocId + '/export?mimeType=text/plain', {
            headers: { Authorization: 'Bearer ' + token },
            muteHttpExceptions: true
          });
          if (respTxt.getResponseCode() === 200) {
            textoExtraido = respTxt.getContentText('UTF-8');
          }
        }
      }
    } finally {
      if (tempId) {
        try { Drive.Files.remove(tempId); } catch (eDel) {
          try { DriveApp.getFileById(tempId).setTrashed(true); } catch (e2) {}
        }
      }
    }

    // Fallback final: se for PDF e a conversão HTML não retornou, envia o pdfBase64 para o navegador extrair via pdf.js!
    var resPdf = (!textoExtraido) ? converterArquivoParaResultadoPdf(fileObj) : null;

    return ContentService
      .createTextOutput(JSON.stringify({
        status: (textoExtraido || (resPdf && resPdf.pdfBase64)) ? 'ok' : 'empty',
        musica: nomeMusica,
        texto: textoExtraido || '',
        pdfBase64: (resPdf && resPdf.pdfBase64) ? resPdf.pdfBase64 : ''
      }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
// ============================================================================
// FUNÇÕES DA PASTA GDRUM NO GOOGLE DRIVE (IGUAL AO VS)
// ============================================================================
function obterOuCriarPastaGdrum() {
  var folderId = extrairIdDaPasta(PASTA_GDRUM_LINK_OPCIONAL);
  if (folderId) {
    try { return DriveApp.getFolderById(folderId); } catch (e) {}
  }
  try {
    var folders = DriveApp.getFoldersByName(NOME_PASTA_GDRUM);
    if (folders.hasNext()) return folders.next();
    return DriveApp.createFolder(NOME_PASTA_GDRUM);
  } catch (e) {}
  return null;
}

function classificarSlotGdrum(nomeArquivo) {
  var n = String(nomeArquivo || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/\b(var1|variacao\s*1|loop\s*1|levada\s*1|verso|ritmo\s*1)\b/.test(n)) return 'var1';
  if (/\b(var2|variacao\s*2|loop\s*2|levada\s*2|refrao|ritmo\s*2)\b/.test(n)) return 'var2';
  if (/\b(var3|variacao\s*3|loop\s*3|levada\s*3|ponte|solo|ritmo\s*3)\b/.test(n)) return 'var3';
  if (/\b(fill1|virada\s*1)\b/.test(n)) return 'fill1';
  if (/\b(fill2|virada\s*2)\b/.test(n)) return 'fill2';
  if (/\b(fill3|virada\s*3)\b/.test(n)) return 'fill3';
  if (/\b(acabamento|ataque|crash|prato)\b/.test(n)) return 'acabamento';
  if (/\b(final|fim|ending)\b/.test(n)) return 'final';
  if (/\b(parada|breque|stop)\b/.test(n)) return 'parada';
  if (/\b(kick|bumbo)\b/.test(n)) return 'kick';
  if (/\b(snare|caixa)\b/.test(n)) return 'snare';
  if (/\b(hat|chimbal|hihat)\b/.test(n)) return 'hat';
  return 'var1';
}

function listarEstilosGdrumDoDrive() {
  try {
    var raiz = obterOuCriarPastaGdrum();
    if (!raiz) {
      return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: 'Não foi possível acessar a pasta gDrum no Drive.' })).setMimeType(ContentService.MimeType.JSON);
    }
    var subpastas = raiz.getFolders();
    var estilos = [];

    while (subpastas.hasNext()) {
      var sub = subpastas.next();
      var nomePasta = sub.getName();
      var mBpm = nomePasta.match(/(\d{2,3})\s*bpm/i);
      var bpmExtraido = mBpm ? parseInt(mBpm[1], 10) : 120;
      var arqIter = sub.getFiles();
      var slots = {};

      while (arqIter.hasNext()) {
        var f = arqIter.next();
        var fNome = f.getName();
        if (!/\.(wav|mp3|m4a|ogg|aac|webm)$/i.test(fNome)) continue;
        var slotKey = classificarSlotGdrum(fNome);
        slots[slotKey] = {
          audioRef: f.getId(),
          nomeArquivo: fNome,
          tamanhoKb: Math.round(f.getSize() / 1024)
        };
      }

      estilos.push({
        folderRef: sub.getId(),
        nome: nomePasta,
        bpm: bpmExtraido,
        slots: slots
      });
    }

    estilos.sort(function(a, b) { return a.nome.localeCompare(b.nome, 'pt-BR'); });

    return ContentService.createTextOutput(JSON.stringify({
      status: 'ok',
      folderUrl: raiz.getUrl(),
      estilos: estilos
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: err.toString() })).setMimeType(ContentService.MimeType.JSON);
  }
}

function salvarAudioGdrumNoDrive(payload) {
  try {
    var raiz = obterOuCriarPastaGdrum();
    if (!raiz) throw new Error('Pasta gDrum não localizada.');
    var nomeEstilo = String(payload.estilo || 'Worship 120bpm').trim();
    var slotKey = String(payload.slotKey || 'var1').trim();
    var fileName = String(payload.fileName || (slotKey + '.wav')).trim();
    var mimeType = String(payload.mimeType || 'audio/wav');
    var base64Data = String(payload.base64 || '').replace(/^data:[^;]+;base64,/, '');

    var subIter = raiz.getFoldersByName(nomeEstilo);
    var pastaEstilo = subIter.hasNext() ? subIter.next() : raiz.createFolder(nomeEstilo);

    // Remove arquivo anterior do mesmo slot se existir
    var existing = pastaEstilo.getFiles();
    while (existing.hasNext()) {
      var ef = existing.next();
      if (classificarSlotGdrum(ef.getName()) === slotKey) {
        ef.setTrashed(true);
      }
    }

    var blob = Utilities.newBlob(Utilities.base64Decode(base64Data), mimeType, fileName);
    var novoArq = pastaEstilo.createFile(blob);

    return ContentService.createTextOutput(JSON.stringify({
      status: 'ok',
      audioRef: novoArq.getId(),
      folderRef: pastaEstilo.getId(),
      fileName: novoArq.getName()
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: err.toString() })).setMimeType(ContentService.MimeType.JSON);
  }
}
// ============================================================================
// GERADOR DE VOZ FALADA EM PORTUGUÊS (TTS) PARA A FAIXA GUIA.WAV DO REAPER
// ============================================================================
function gerarAudioTtsPortuguesBase64(texto) {
  try {
    var frase = String(texto || 'Refrão').trim();
    var url = 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=pt-BR&q=' + encodeURIComponent(frase);
    var resp = UrlFetchApp.fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      muteHttpExceptions: true
    });

    if (resp.getResponseCode() === 200) {
      var b64 = Utilities.base64Encode(resp.getBlob().getBytes());
      return ContentService.createTextOutput(JSON.stringify({
        status: 'ok',
        texto: frase,
        mimeType: 'audio/mpeg',
        base64: b64
      })).setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(JSON.stringify({
      status: 'error',
      message: 'Falha ao sintetizar voz HTTP ' + resp.getResponseCode()
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: 'error',
      message: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}
// ============================================================================
// LEITOR UNIVERSAL DE PADS DO GOOGLE DRIVE (ACEITA LINK DIRETO + SUBPASTAS + PT/EN)
// ============================================================================
function obterPastaPadsPorLinkOuNome(customLinkOrId) {
  var id = extrairIdDaPasta(customLinkOrId || PASTA_PADS_LINK_OPCIONAL);
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) {}
  }
  try {
    var folders = DriveApp.getFoldersByName(NOME_PASTA_PADS || 'Pads');
    if (folders.hasNext()) return folders.next();
    return DriveApp.createFolder(NOME_PASTA_PADS || 'Pads');
  } catch (e2) {}
  return null;
}

function extrairNotaMusicalDoArquivoPad(nomeArquivo) {
  var semExt = String(nomeArquivo || '').replace(/\.[a-z0-9]+$/i, '').trim();
  var norm = semExt.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // 1. Suporte a nomes em Português (Do, Do#, Re, Re#, Mi, Fa, Fa#, Sol, Sol#, La, La#, Si)
  var mapPt = [
    { re: /\bdo\s*(?:#|sustenido|s)\b/i, n: 'C#' },
    { re: /\bre\s*(?:b|bemol)\b/i,       n: 'C#' },
    { re: /\bre\s*(?:#|sustenido|s)\b/i, n: 'Eb' },
    { re: /\bmi\s*(?:b|bemol)\b/i,       n: 'Eb' },
    { re: /\bfa\s*(?:#|sustenido|s)\b/i, n: 'F#' },
    { re: /\bsol\s*(?:b|bemol)\b/i,      n: 'F#' },
    { re: /\bsol\s*(?:#|sustenido|s)\b/i,n: 'Ab' },
    { re: /\bla\s*(?:b|bemol)\b/i,       n: 'Ab' },
    { re: /\bla\s*(?:#|sustenido|s)\b/i, n: 'Bb' },
    { re: /\bsi\s*(?:b|bemol)\b/i,       n: 'Bb' },
    { re: /\bdo\b/i, n: 'C' }, { re: /\bre\b/i, n: 'D' }, { re: /\bmi\b/i, n: 'E' },
    { re: /\bfa\b/i, n: 'F' }, { re: /\bsol\b/i, n: 'G' }, { re: /\bla\b/i, n: 'A' }, { re: /\bsi\b/i, n: 'B' }
  ];
  for (var i = 0; i < mapPt.length; i++) {
    if (mapPt[i].re.test(norm)) return mapPt[i].n;
  }

  // 2. Limpa palavras comuns e numeração inicial ("01 - Warm Pad C#.mp3" -> "C#")
  var limpo = semExt
    .replace(/\b(continuous|continuo|pad|pads|worship|ambient|atmos|warm|shimmer|soft|drone|loop|track|faixa|tom|key|major|minor|maior|menor)\b/gi, ' ')
    .replace(/^\s*\d{1,2}\s*[-_.\s)\]]*\s*/, ' ')
    .trim();

  var m = limpo.match(/(?:^|[^A-Za-z])([A-G](?:#|b|s)?)(?:m|maj|min|7|9|sus|add)?(?:$|[^A-Za-z])/i)
       || semExt.match(/([A-G](?:#|b)?)\s*$/i);
  if (!m || !m[1]) return null;

  var raw = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase().replace('s', '#');
  var map = {
    'C': 'C', 'B#': 'C', 'C#': 'C#', 'Db': 'C#', 'D': 'D', 'D#': 'Eb', 'Eb': 'Eb',
    'E': 'E', 'Fb': 'E', 'F': 'F', 'E#': 'F', 'F#': 'F#', 'Gb': 'F#', 'G': 'G',
    'G#': 'Ab', 'Ab': 'Ab', 'A': 'A', 'A#': 'Bb', 'Bb': 'Bb', 'B': 'B', 'Cb': 'B'
  };
  return map[raw] || null;
}

function lerTonsDeUmaPastaPad(folderObj) {
  var arqIter = folderObj.getFiles();
  var tons = {};
  var todosArquivos = [];
  while (arqIter.hasNext()) {
    var f = arqIter.next();
    var fNome = f.getName();
    var mime = String(f.getMimeType() || '').toLowerCase();
    var isAudio = /\.(wav|mp3|m4a|ogg|aac|flac)$/i.test(fNome) || mime.indexOf('audio/') === 0;
    if (!isAudio) continue;
    todosArquivos.push(fNome);
    var nota = extrairNotaMusicalDoArquivoPad(fNome);
    if (nota) {
      tons[nota] = {
        audioRef: f.getId(),
        nomeArquivo: fNome,
        extensao: (fNome.match(/\.([a-z0-9]+)$/i) || ['', 'mp3'])[1].toLowerCase()
      };
    }
  }
  return { tons: tons, debugFiles: todosArquivos };
}

function listarPacksPadsDoDrive(customLinkOrId) {
  try {
    var raiz = obterPastaPadsPorLinkOuNome(customLinkOrId);
    if (!raiz) {
      return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: 'Pasta Pads não encontrada ou sem permissão.' })).setMimeType(ContentService.MimeType.JSON);
    }

    var packs = [];
    var debugList = [];

    function varrerPastaRecursivo(pasta, prefixo, nivel) {
      if (nivel > 3) return;
      var res = lerTonsDeUmaPastaPad(pasta);
      if (res.debugFiles.length > 0) debugList = debugList.concat(res.debugFiles);
      if (Object.keys(res.tons).length > 0) {
        packs.push({
          folderRef: pasta.getId(),
          nome: prefixo || pasta.getName(),
          tons: res.tons
        });
      }
      var subIter = pasta.getFolders();
      while (subIter.hasNext()) {
        var sub = subIter.next();
        var novoNome = prefixo ? (prefixo + ' / ' + sub.getName()) : sub.getName();
        varrerPastaRecursivo(sub, novoNome, nivel + 1);
      }
    }

    varrerPastaRecursivo(raiz, '', 1);
    packs.sort(function(a, b) { return a.nome.localeCompare(b.nome, 'pt-BR'); });

    return ContentService.createTextOutput(JSON.stringify({
      status: 'ok',
      folderUrl: raiz.getUrl(),
      folderName: raiz.getName(),
      packs: packs,
      debugFilesCount: debugList.length,
      debugSample: debugList.slice(0, 10)
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: err.toString() })).setMimeType(ContentService.MimeType.JSON);
  }
}

// ============================================================================
// FUNÇÕES DA ABA PARTITURAS (GOOGLE DRIVE)
// ============================================================================
function obterPastaPartituras() {
  var folderId = extrairIdDaPasta(PASTA_PARTITURAS_LINK);
  if (folderId) {
    try { return DriveApp.getFolderById(folderId); } catch (e) {}
  }
  try {
    var folders = DriveApp.getFoldersByName(NOME_PASTA_PARTITURAS || 'Partituras');
    if (folders.hasNext()) return folders.next();
  } catch (e2) {}
  return null;
}

function listarPartiturasDoDrive() {
  try {
    var raiz = obterPastaPartituras();
    if (!raiz) {
      return ContentService.createTextOutput(JSON.stringify({
        status: 'error',
        message: 'Pasta de Partituras não localizada no Google Drive.'
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var itens = [];

    function varrerPartituras(pasta, categoria, nivel) {
      if (nivel > 3) return;
      var files = pasta.getFiles();
      while (files.hasNext()) {
        var f = files.next();
        var nome = f.getName();
        var mime = String(f.getMimeType() || '').toLowerCase();
        if (/^_temp_doxa_/i.test(nome)) continue;
        var isSuportado =
          mime.indexOf('pdf') !== -1 ||
          mime.indexOf('image/') === 0 ||
          mime === 'application/vnd.google-apps.document' ||
          /\.(pdf|png|jpg|jpeg|webp|mscz|mxl|musicxml|xml|gp|gp5|gpx)$/i.test(nome);
        if (!isSuportado) continue;

        var mExt = nome.match(/\.([a-zA-Z0-9]+)$/);
        var ext = mExt ? mExt[1].toLowerCase() : (mime === 'application/vnd.google-apps.document' ? 'pdf' : 'pdf');
        var tipo = (mime.indexOf('image/') === 0 || /^(png|jpg|jpeg|webp)$/.test(ext))
          ? 'imagem'
          : (/^(mscz|mxl|musicxml|xml|gp|gp5|gpx)$/.test(ext) ? 'arquivo' : 'pdf');

        itens.push({
          fileId: f.getId(),
          nomeArquivo: nome,
          titulo: nome.replace(/\.[a-zA-Z0-9]+$/, ''),
          categoria: categoria || 'Geral',
          extensao: ext,
          tipo: tipo,
          mimeType: mime,
          tamanhoMb: Math.round((f.getSize() / (1024 * 1024)) * 100) / 100,
          viewUrl: 'https://drive.google.com/file/d/' + f.getId() + '/view',
          previewUrl: 'https://drive.google.com/file/d/' + f.getId() + '/preview',
          downloadUrl: 'https://drive.google.com/uc?export=download&id=' + f.getId()
        });
      }

      var subs = pasta.getFolders();
      while (subs.hasNext()) {
        var sub = subs.next();
        var novaCat = categoria && categoria !== 'Geral' ? (categoria + ' / ' + sub.getName()) : sub.getName();
        varrerPartituras(sub, novaCat, nivel + 1);
      }
    }

    varrerPartituras(raiz, 'Geral', 1);
    itens.sort(function(a, b) {
      var c = a.categoria.localeCompare(b.categoria, 'pt-BR');
      return c !== 0 ? c : a.titulo.localeCompare(b.titulo, 'pt-BR');
    });

    return ContentService.createTextOutput(JSON.stringify({
      status: 'ok',
      folderUrl: raiz.getUrl(),
      total: itens.length,
      partituras: itens
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: 'error',
      message: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

function obterPartituraBase64DoDrive(fileId) {
  try {
    if (!fileId) throw new Error('Partitura não informada.');
    var f = DriveApp.getFileById(fileId);
    var mime = String(f.getMimeType() || '').toLowerCase();
    if (mime === 'application/vnd.google-apps.document') {
      var pdfBlob = f.getAs(MimeType.PDF);
      return ContentService.createTextOutput(JSON.stringify({
        status: 'ok',
        fileId: fileId,
        nomeArquivo: f.getName() + '.pdf',
        mimeType: 'application/pdf',
        base64: Utilities.base64Encode(pdfBlob.getBytes())
      })).setMimeType(ContentService.MimeType.JSON);
    }
    return ContentService.createTextOutput(JSON.stringify({
      status: 'ok',
      fileId: fileId,
      nomeArquivo: f.getName(),
      mimeType: mime || 'application/pdf',
      base64: Utilities.base64Encode(f.getBlob().getBytes())
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: 'error',
      message: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

// ============================================================================
// SINCRONIZAÇÃO NA NUVEM (DRIVE) DO ESTÚDIO MIDI / HOLYRICS / GUIA (NA PASTA VS)
// ============================================================================
function encontrarOuCriarPastaMusicaVs(folderRef, nomeMusica, criarSeNaoExistir) {
  if (folderRef) {
    try { return DriveApp.getFolderById(folderRef); } catch (e) {}
  }
  var raizVs = obterPastaDeVs();
  if (!raizVs) return null;

  var alvoNorm = normalizarTexto(removerPrefixoHino(nomeMusica || ''));
  if (alvoNorm) {
    var subs = raizVs.getFolders();
    var melhor = null;
    while (subs.hasNext()) {
      var sub = subs.next();
      var subNorm = normalizarTexto(removerPrefixoHino(sub.getName()));
      if (subNorm === alvoNorm) return sub;
      if (!melhor && alvoNorm.length >= 4 && (subNorm.indexOf(alvoNorm) !== -1 || alvoNorm.indexOf(subNorm) !== -1)) {
        melhor = sub;
      }
    }
    if (melhor) return melhor;
  }

  if (criarSeNaoExistir && nomeMusica) {
    var nomeLimpo = String(nomeMusica).replace(/[\\/:*?"<>|]/g, '').trim() || 'Musica_DOXA';
    return raizVs.createFolder(nomeLimpo);
  }
  return null;
}

function substituirOuCriarArquivoNaPasta(pasta, fileName, blob) {
  var existing = pasta.getFilesByName(fileName);
  while (existing.hasNext()) {
    try { existing.next().setTrashed(true); } catch (e) {}
  }
  return pasta.createFile(blob);
}

function salvarAutomacaoMusicaNoDrive(payload) {
  try {
    var nomeMusica = String(payload.musica || '').trim();
    if (!nomeMusica) throw new Error('Nome da música não informado.');

    var pastaMusica = encontrarOuCriarPastaMusicaVs(payload.folderRef || '', nomeMusica, true);
    if (!pastaMusica) throw new Error('Pasta raiz VS não localizada no Google Drive.');

    var salvos = [];
    var safeTitle = nomeMusica.replace(/[\\/:*?"<>|]/g, '').trim() || 'Musica';

    // 1. Salva doxa_automacao.json (slides, tempos, cues, BPM e letra Holyrics)
    if (payload.automacao) {
      var jsonStr = JSON.stringify(payload.automacao, null, 2);
      var jsonBlob = Utilities.newBlob(jsonStr, 'application/json', 'doxa_automacao.json');
      substituirOuCriarArquivoNaPasta(pastaMusica, 'doxa_automacao.json', jsonBlob);
      salvos.push('doxa_automacao.json');
    }

    // 2. Salva arquivo .MID (Holyrics)
    if (payload.midiBase64) {
      var cleanMidiB64 = String(payload.midiBase64).replace(/^data:[^;]+;base64,/, '');
      var midiName = safeTitle + '_Holyrics.mid';
      var midiBlob = Utilities.newBlob(Utilities.base64Decode(cleanMidiB64), 'audio/midi', midiName);
      substituirOuCriarArquivoNaPasta(pastaMusica, midiName, midiBlob);
      salvos.push(midiName);
    }

    // 3. Salva Guia.wav (se já tiver sido gerada no app)
    if (payload.guideWavBase64) {
      var cleanWavB64 = String(payload.guideWavBase64).replace(/^data:[^;]+;base64,/, '');
      var wavName = safeTitle + ' - Guia.wav';
      var wavBlob = Utilities.newBlob(Utilities.base64Decode(cleanWavB64), 'audio/wav', wavName);
      substituirOuCriarArquivoNaPasta(pastaMusica, wavName, wavBlob);
      salvos.push(wavName);
    }

    // 4. Salva Letra limpa para Holyrics (.TXT) na pasta VS da música (DOXA v7.0.8)
    if (payload.holyricsTxt && String(payload.holyricsTxt).trim()) {
      var txtName = safeTitle + '_Letra_Holyrics.txt';
      var txtBlob = Utilities.newBlob(String(payload.holyricsTxt), 'text/plain;charset=utf-8', txtName);
      substituirOuCriarArquivoNaPasta(pastaMusica, txtName, txtBlob);
      salvos.push(txtName);
    }

    return ContentService.createTextOutput(JSON.stringify({
      status: 'ok',
      folderRef: pastaMusica.getId(),
      folderName: pastaMusica.getName(),
      savedFiles: salvos
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: 'error',
      message: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

function obterAutomacaoMusicaDrive(folderRef, nomeMusica) {
  try {
    var pastaMusica = encontrarOuCriarPastaMusicaVs(folderRef || '', nomeMusica || '', false);
    if (!pastaMusica) {
      return ContentService.createTextOutput(JSON.stringify({ status: 'ok', found: false })).setMimeType(ContentService.MimeType.JSON);
    }

    var files = pastaMusica.getFilesByName('doxa_automacao.json');
    if (!files.hasNext()) {
      return ContentService.createTextOutput(JSON.stringify({ status: 'ok', found: false, folderRef: pastaMusica.getId(), folderName: pastaMusica.getName() })).setMimeType(ContentService.MimeType.JSON);
    }

    var jsonFile = files.next();
    var content = jsonFile.getBlob().getDataAsString('UTF-8');
    var parsed = JSON.parse(content);

    return ContentService.createTextOutput(JSON.stringify({
      status: 'ok',
      found: true,
      folderRef: pastaMusica.getId(),
      folderName: pastaMusica.getName(),
      automacao: parsed
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: 'error',
      message: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

// ============================================================================
// CONSTRUTOR DE MEDLEYS DOXA — SUBPASTA '_Medleys' DENTRO DA PASTA VS
// ============================================================================
function obterOuCriarSubpastaMedleys(criarSeNaoExistir) {
  var raizVs = obterPastaDeVs();
  if (!raizVs) return null;

  var nomeAlvo = NOME_SUBPASTA_MEDLEYS || '_Medleys';
  var subs = raizVs.getFolders();
  while (subs.hasNext()) {
    var sub = subs.next();
    if (/^_?medleys$/i.test(String(sub.getName() || '').trim())) {
      return sub;
    }
  }
  if (criarSeNaoExistir) {
    return raizVs.createFolder(nomeAlvo);
  }
  return null;
}

function listarMedleysDoDrive() {
  try {
    var pastaMedleys = obterOuCriarSubpastaMedleys(true);
    if (!pastaMedleys) {
      return ContentService.createTextOutput(JSON.stringify({
        status: 'error',
        message: 'Pasta raiz VS não localizada no Google Drive.'
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var files = pastaMedleys.getFiles();
    var medleys = [];

    while (files.hasNext()) {
      var f = files.next();
      var nome = f.getName();
      if (!/\.json$/i.test(nome)) continue;
      try {
        var raw = f.getBlob().getDataAsString('UTF-8');
        var parsed = JSON.parse(raw);
        if (parsed && parsed.nome) {
          parsed.fileId = f.getId();
          parsed.fileName = nome;
          medleys.push(parsed);
        }
      } catch (eParse) {}
    }

    medleys.sort(function(a, b) {
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });

    return ContentService.createTextOutput(JSON.stringify({
      status: 'ok',
      folderUrl: pastaMedleys.getUrl(),
      folderName: pastaMedleys.getName(),
      total: medleys.length,
      medleys: medleys
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: 'error',
      message: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

function salvarMedleyNoDrive(payload) {
  try {
    var medley = payload.medley;
    if (!medley || !medley.nome) throw new Error('Dados do medley não informados.');

    var pastaMedleys = obterOuCriarSubpastaMedleys(true);
    if (!pastaMedleys) throw new Error('Pasta raiz VS não localizada no Google Drive.');

    var safeName = String(medley.nome).replace(/[\\/:*?"<>|]/g, '').trim() || 'Medley_DOXA';
    var fileName = safeName + '.json';

    // Remove arquivo anterior se estiver renomeando um medley existente
    if (medley.fileId) {
      try { DriveApp.getFileById(medley.fileId).setTrashed(true); } catch (eOld) {}
    }
    var existing = pastaMedleys.getFilesByName(fileName);
    while (existing.hasNext()) {
      try { existing.next().setTrashed(true); } catch (eDup) {}
    }

    medley.updatedAt = new Date().toISOString();
    var blob = Utilities.newBlob(JSON.stringify(medley, null, 2), 'application/json', fileName);
    var created = pastaMedleys.createFile(blob);

    return ContentService.createTextOutput(JSON.stringify({
      status: 'ok',
      fileId: created.getId(),
      fileName: created.getName(),
      folderUrl: pastaMedleys.getUrl()
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: 'error',
      message: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

function excluirMedleyNoDrive(payload) {
  try {
    var fileId = payload.fileId || '';
    var fileName = payload.fileName || '';
    if (fileId) {
      DriveApp.getFileById(fileId).setTrashed(true);
    } else if (fileName) {
      var pastaMedleys = obterOuCriarSubpastaMedleys(false);
      if (pastaMedleys) {
        var files = pastaMedleys.getFilesByName(fileName);
        while (files.hasNext()) files.next().setTrashed(true);
      }
    }
    return ContentService.createTextOutput(JSON.stringify({ status: 'ok' })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: err.toString() })).setMimeType(ContentService.MimeType.JSON);
  }
}


// ============================================================================
// SALVAR / ATUALIZAR CIFRA EM .TXT NA PASTA 'Cifras' DO GOOGLE DRIVE
// ============================================================================
function salvarCifraTxtNoDrive(payload) {
  try {
    var nomeMusica = String(payload.musica || '').trim();
    var textoCifra = String(payload.texto || '');
    if (!nomeMusica) throw new Error('Nome da música não informado.');
    var pastaCifras = obterPastaDeCifras();
    if (!pastaCifras) throw new Error('Pasta Cifras não localizada no Google Drive.');

    var safeName = nomeMusica.replace(/[\\/:*?"<>|]/g, '').trim() || 'Cifra_DOXA';
    var fileName = safeName + '.txt';
    var existing = pastaCifras.getFilesByName(fileName);
    var fileObj = null;
    if (existing.hasNext()) {
      fileObj = existing.next();
      fileObj.setContent(textoCifra);
    } else {
      var blob = Utilities.newBlob(textoCifra, 'text/plain;charset=utf-8', fileName);
      fileObj = pastaCifras.createFile(blob);
    }

    return ContentService.createTextOutput(JSON.stringify({
      status: 'ok',
      fileId: fileObj.getId(),
      fileName: fileObj.getName(),
      viewUrl: 'https://drive.google.com/file/d/' + fileObj.getId() + '/view'
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: 'error',
      message: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}


// ============================================================================
// MIGRAÇÃO EM LOTE NO GOOGLE DRIVE: DOCX / GOOGLE DOCS -> .TXT LIMPO + BACKUP
// Como rodar: no editor do Apps Script, selecione "migrarCifrasDocxParaTxtNoDrive"
// na barra superior e clique em "Executar" (pode rodar novamente até finalizar tudo).
// ============================================================================
function obterOuCriarPastaBackupDocx(pastaCifras) {
  var nomeBkp = (typeof NOME_PASTA_BACKUP_DOCX !== 'undefined' && NOME_PASTA_BACKUP_DOCX)
    ? NOME_PASTA_BACKUP_DOCX
    : 'Backup_Cifras_DOCX';
  try {
    var parents = pastaCifras.getParents();
    if (parents.hasNext()) {
      var pai = parents.next();
      var existPai = pai.getFoldersByName(nomeBkp);
      return existPai.hasNext() ? existPai.next() : pai.createFolder(nomeBkp);
    }
  } catch (e) {}
  var existRoot = DriveApp.getFoldersByName(nomeBkp);
  return existRoot.hasNext() ? existRoot.next() : DriveApp.createFolder(nomeBkp);
}

function ehAcordeValidoGs(palavra) {
  var limpa = String(palavra || '').replace(/^[(\[]+|[)\],.;:]+$/g, '');
  if (!limpa) return false;
  return /^[A-G][#b]?(?:m|maj|min|dim|aug|sus|add|M|\+|°|º)?(?:2|4|5|6|7|9|11|13|M|\+|-)*?(?:\([#b+-]?\d+(?:\/[#b+-]?\d+)*\))?(?:\/[A-G][#b]?)?$/.test(limpa);
}

function ehLinhaDeAcordesGs(linha) {
  var tr = String(linha || '').trim();
  if (!tr) return false;
  var semTags = tr.replace(/\[.*?\]|\(.*?x\)/gi, ' ').trim();
  if (!semTags) return false;
  var tokens = semTags.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  var ac = 0;
  for (var i = 0; i < tokens.length; i++) {
    if (ehAcordeValidoGs(tokens[i])) ac++;
  }
  return (ac / tokens.length) >= 0.6;
}

function ehLinhaDeSecaoGs(linha) {
  return /^\s*\[?\s*(intro|introdu[cç][aã]o|verso\s*\d*|primeira\s+parte|segunda\s+parte|terceira\s+parte|pr[eé]-?refr[aã]o|refr[aã]o(?:\s+final)?|coro|ponte(?:\s*\(.*?\))?|bridge|instrumental|solo|interl[uú]dio|final|fim)\s*:?\s*\]?\s*$/i.test(String(linha || ''));
}

function ehLinhaRodapeVersiculoGs(linha) {
  var tr = String(linha || '').trim();
  if (!tr) return false;
  var norm = normalizarTexto(tr);
  if (typeof VERSICULO_RODAPE_PADRAO_OPCIONAL !== 'undefined' && VERSICULO_RODAPE_PADRAO_OPCIONAL) {
    var alvo = normalizarTexto(VERSICULO_RODAPE_PADRAO_OPCIONAL);
    if (alvo && norm.indexOf(alvo) !== -1) return true;
  }
  // Detecta referências bíblicas no rodapé (ex: "Salmos 150:6", "2 Coríntios 12:9", "João 4:23-24")
  if (/\b(?:g[eê]nesis|[eê]xodo|lev[ií]tico|n[uú]meros|deuteron[oô]mio|josu[eé]|ju[ií]zes|rute|samuel|reis|cr[oô]nicas|esdras|neemias|ester|j[oó]|salmos?|prov[eé]rbios|eclesiastes|cantares|isa[ií]as|jeremias|lamenta[cç][oõ]es|ezequiel|daniel|os[eé]ias|joel|am[oó]s|obadias|jonas|miqu[eé]ias|naum|habacuque|sofonias|ageu|zacarias|malaquias|mateus|marcos|lucas|jo[aã]o|atos|romanos|cor[ií]ntios|g[aá]latas|ef[eé]sios|filipenses|colossenses|tessalonicenses|tim[oó]teo|tito|filemom|hebreus|tiago|pedro|judas|apocalipse|sl|jo|mt|rm|is|fp|cl|hb|ap|ef|gl|sm|cr)\s+\d{1,3}\s*[:.,]\s*\d{1,3}/i.test(tr)) {
    return true;
  }
  return false;
}

function limparCifraMigracaoDocx(textoBruto, nomeArquivoBase) {
  var raw = String(textoBruto || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\t/g, '    ');

  var work = raw.split('\n').map(function(l) { return l.replace(/\s+$/, ''); });

  while (work.length > 0 && !work[0].trim()) work.shift();
  while (work.length > 0 && !work[work.length - 1].trim()) work.pop();

  // 1. Remove cabeçalho no topo (Nome da Música, Autor, Tom: X, BPM) até a 1ª seção ou 1ª linha de acordes
  var firstMusicIdx = -1;
  var nonEmptySeen = 0;
  for (var i = 0; i < work.length; i++) {
    if (!work[i].trim()) continue;
    nonEmptySeen++;
    if (ehLinhaDeSecaoGs(work[i]) || ehLinhaDeAcordesGs(work[i])) {
      firstMusicIdx = i;
      break;
    }
    if (nonEmptySeen >= 7) break;
  }

  if (firstMusicIdx > 0) {
    work = work.slice(firstMusicIdx);
  } else {
    var baseNorm = normalizarTexto(nomeArquivoBase);
    var cleanedTop = 0;
    while (work.length > 0 && cleanedTop < 5) {
      var cur = work[0].trim();
      if (!cur) { work.shift(); continue; }
      var curNorm = normalizarTexto(cur);
      var isMeta = /^\s*(tom|tonalidade|bpm|tempo|andamento|afina[cç][aã]o|capotraste|capo|autor|cantor|artista|cifra\s*club)\s*[:\-]/i.test(cur);
      var matchesName = baseNorm && curNorm.length >= 4 && (curNorm.indexOf(baseNorm) !== -1 || baseNorm.indexOf(curNorm) !== -1);
      if (isMeta || matchesName) {
        work.shift();
        cleanedTop++;
      } else {
        break;
      }
    }
  }

  // 2. Remove rodapé padrão (versículo bíblico nas últimas linhas do corpo)
  var removedFooterCount = 0;
  while (work.length > 0 && removedFooterCount < 4) {
    var last = work[work.length - 1].trim();
    if (!last) { work.pop(); continue; }
    if (ehLinhaRodapeVersiculoGs(last)) {
      work.pop();
      removedFooterCount++;
      // Se a linha imediatamente anterior for a citação entre aspas do versículo, remove também
      while (work.length > 0 && !work[work.length - 1].trim()) work.pop();
      if (work.length > 0 && /^[“"']/.test(work[work.length - 1].trim()) && !ehLinhaDeAcordesGs(work[work.length - 1])) {
        work.pop();
        removedFooterCount++;
      }
    } else {
      break;
    }
  }

  // 3. Padroniza seções ([Intro], [Verso], [Refrão], [Ponte]...) e limpa excesso de linhas vazias
  var out = [];
  var blankStreak = 0;
  var secRegex = /^\s*\[?\s*(intro|introdu[cç][aã]o|verso\s*\d*|primeira\s+parte|segunda\s+parte|terceira\s+parte|pr[eé]-?refr[aã]o|refr[aã]o(?:\s+final)?|coro|ponte(?:\s*\(.*?\))?|bridge|instrumental|solo|interl[uú]dio|final|fim)\s*:?\s*\]?\s*$/i;

  for (var k = 0; k < work.length; k++) {
    var ln = work[k];
    if (!ln.trim()) {
      blankStreak++;
      if (blankStreak <= 1 && out.length > 0) out.push('');
      continue;
    }
    blankStreak = 0;
    var mSec = ln.trim().match(secRegex);
    if (mSec) {
      out.push('[' + mSec[1].trim() + ']');
    } else {
      out.push(ln.replace(/\s+$/, ''));
    }
  }

  while (out.length > 0 && !out[out.length - 1].trim()) out.pop();
  return out.join('\n');
}

function migrarCifrasDocxParaTxtNoDrive() {
  var inicioMs = new Date().getTime();
  var LIMITE_MS = 250000; // ~4min10s (margem segura contra limite de 6min do Apps Script)

  var pastaCifras = obterPastaDeCifras();
  if (!pastaCifras) {
    Logger.log('ERRO: Pasta Cifras não encontrada.');
    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: 'Pasta Cifras não encontrada.' })).setMimeType(ContentService.MimeType.JSON);
  }

  var pastaBackupRaiz = obterOuCriarPastaBackupDocx(pastaCifras);
  var token = ScriptApp.getOAuthToken();
  var stats = { convertidos: 0, pulados: 0, erros: 0, interrompidoPorTempo: false, detalhesErros: [] };

  function processarPastaRecursivo(pastaOrigem, pastaBackup, nivel) {
    if (nivel > 2 || stats.interrompidoPorTempo) return;

    var files = pastaOrigem.getFiles();
    var fila = [];
    while (files.hasNext()) {
      var f = files.next();
      var nome = f.getName();
      var mime = String(f.getMimeType() || '').toLowerCase();
      if (/^_temp_doxa_/i.test(nome) || /^~\$/.test(nome)) continue;
      if (/\bletra(s)?\b/i.test(nome) && !/\bcifra\b/i.test(nome)) continue;

      var ehDocx = /\.(docx|doc)$/i.test(nome) || mime.indexOf('wordprocessingml') !== -1 || mime.indexOf('msword') !== -1;
      var ehGdoc = (mime === 'application/vnd.google-apps.document');
      if (ehDocx || ehGdoc) {
        fila.push({ file: f, nome: nome, ehGdoc: ehGdoc });
      }
    }

    for (var i = 0; i < fila.length; i++) {
      if ((new Date().getTime() - inicioMs) > LIMITE_MS) {
        stats.interrompidoPorTempo = true;
        break;
      }

      var item = fila[i];
      var nomeBase = item.nome.replace(/\.(docx|doc)$/i, '').trim();
      var txtFileName = nomeBase + '.txt';
      var tempId = '';

      try {
        var targetDocId = '';
        if (item.ehGdoc) {
          targetDocId = item.file.getId();
        } else if (typeof Drive !== 'undefined' && Drive.Files) {
          var blob = item.file.getBlob();
          if (typeof Drive.Files.create === 'function') {
            var created = Drive.Files.create(
              { name: '_temp_doxa_mig_' + Date.now(), mimeType: 'application/vnd.google-apps.document' },
              blob,
              { supportsAllDrives: true }
            );
            tempId = created.id;
          } else if (typeof Drive.Files.insert === 'function') {
            var inserted = Drive.Files.insert(
              { title: '_temp_doxa_mig_' + Date.now(), mimeType: 'application/vnd.google-apps.document' },
              blob,
              { convert: true, supportsAllDrives: true }
            );
            tempId = inserted.id;
          }
          targetDocId = tempId;
        } else {
          throw new Error('Serviço Drive API não está ativado no Apps Script.');
        }

        if (!targetDocId) throw new Error('Falha ao converter temporariamente para Google Docs.');

        var respTxt = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + targetDocId + '/export?mimeType=text/plain', {
          headers: { Authorization: 'Bearer ' + token },
          muteHttpExceptions: true
        });
        if (respTxt.getResponseCode() !== 200) {
          throw new Error('HTTP ' + respTxt.getResponseCode() + ' ao exportar texto.');
        }

        var textoBruto = respTxt.getContentText('UTF-8');
        var textoLimpo = limparCifraMigracaoDocx(textoBruto, nomeBase);

        if (!textoLimpo || textoLimpo.length < 10) {
          stats.pulados++;
          Logger.log('[PULADO - vazio] ' + item.nome);
        } else {
          // Cria ou substitui o .txt na pasta Cifras
          var existTxt = pastaOrigem.getFilesByName(txtFileName);
          if (existTxt.hasNext()) {
            existTxt.next().setContent(textoLimpo);
          } else {
            pastaOrigem.createFile(Utilities.newBlob(textoLimpo, 'text/plain;charset=utf-8', txtFileName));
          }

          // Move o DOCX/Doc original para a pasta de Backup (fora de Cifras)
          item.file.moveTo(pastaBackup);
          stats.convertidos++;
          Logger.log('[OK] ' + item.nome + ' -> ' + txtFileName + ' (original movido para Backup)');
        }
      } catch (err) {
        stats.erros++;
        stats.detalhesErros.push(item.nome + ': ' + err.toString());
        Logger.log('[ERRO] ' + item.nome + ': ' + err.toString());
      } finally {
        if (tempId) {
          try { Drive.Files.remove(tempId); } catch (eRm) {
            try { DriveApp.getFileById(tempId).setTrashed(true); } catch (eTr) {}
          }
        }
      }
    }

    if (stats.interrompidoPorTempo) return;

    var subs = pastaOrigem.getFolders();
    while (subs.hasNext()) {
      if ((new Date().getTime() - inicioMs) > LIMITE_MS) {
        stats.interrompidoPorTempo = true;
        break;
      }
      var sub = subs.next();
      var subName = sub.getName();
      if (/\bletra(s)?\b/i.test(subName)) continue;
      var existSubBkp = pastaBackup.getFoldersByName(subName);
      var subBkp = existSubBkp.hasNext() ? existSubBkp.next() : pastaBackup.createFolder(subName);
      processarPastaRecursivo(sub, subBkp, nivel + 1);
    }
  }

  processarPastaRecursivo(pastaCifras, pastaBackupRaiz, 0);

  var msg = stats.interrompidoPorTempo
    ? ('Lote parcial concluído (' + stats.convertidos + ' convertidos). Execute novamente para continuar os restantes!')
    : ('Migração concluída! ' + stats.convertidos + ' cifras convertidas para .txt e originais salvos em "' + pastaBackupRaiz.getName() + '".');
  Logger.log('====================================================');
  Logger.log(msg);
  if (stats.erros > 0) Logger.log('Erros (' + stats.erros + '): ' + stats.detalhesErros.join(' | '));

  return ContentService.createTextOutput(JSON.stringify({
    status: stats.interrompidoPorTempo ? 'partial' : 'ok',
    message: msg,
    backupFolderName: pastaBackupRaiz.getName(),
    backupFolderUrl: pastaBackupRaiz.getUrl(),
    convertidos: stats.convertidos,
    pulados: stats.pulados,
    erros: stats.erros,
    detalhesErros: stats.detalhesErros
  })).setMimeType(ContentService.MimeType.JSON);
}


// ============================================================================
// DOXA v6.5.0 — PASTA "Fundos" NO GOOGLE DRIVE (IMAGENS / VÍDEOS DE PROJEÇÃO)
// ============================================================================
function obterOuCriarPastaFundosDrive() {
  var it = DriveApp.getFoldersByName('Fundos');
  if (it.hasNext()) return it.next();
  return DriveApp.createFolder('Fundos');
}

function listarFundosProjecaoDoDrive() {
  try {
    var folder = obterOuCriarPastaFundosDrive();
    var files = folder.getFiles();
    var lista = [];
    while (files.hasNext()) {
      var f = files.next();
      var mime = f.getMimeType() || '';
      if (mime.indexOf('image/') === 0 || mime.indexOf('video/') === 0) {
        var fid = f.getId();
        lista.push({
          id: fid,
          nome: f.getName(),
          mimeType: mime,
          tipo: mime.indexOf('video/') === 0 ? 'video' : 'image',
          url: mime.indexOf('video/') === 0
            ? ('https://drive.google.com/uc?export=download&id=' + fid)
            : ('https://lh3.googleusercontent.com/d/' + fid + '=w1920'),
          thumbUrl: 'https://drive.google.com/thumbnail?id=' + fid + '&sz=w480',
          updatedAt: f.getLastUpdated().getTime()
        });
      }
    }
    lista.sort(function(a, b) { return b.updatedAt - a.updatedAt; });
    return ContentService.createTextOutput(JSON.stringify({
      status: 'ok',
      folderUrl: folder.getUrl(),
      fundos: lista
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: String(err) })).setMimeType(ContentService.MimeType.JSON);
  }
}

function salvarFundoProjecaoNoDrive(payload) {
  try {
    var folder = obterOuCriarPastaFundosDrive();
    var nome = String(payload.fileName || ('Fundo_DOXA_' + Date.now() + '.png')).replace(/[\\/:*?"<>|]/g, '_');
    var mime = payload.mimeType || 'image/png';
    var b64 = String(payload.base64 || '').replace(/^data:[^;]+;base64,/, '');
    var blob = Utilities.newBlob(Utilities.base64Decode(b64), mime, nome);
    var file = folder.createFile(blob);
    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (eShare) {}
    return ContentService.createTextOutput(JSON.stringify({
      status: 'ok',
      id: file.getId(),
      nome: file.getName(),
      folderUrl: folder.getUrl()
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: String(err) })).setMimeType(ContentService.MimeType.JSON);
  }
}


// ============================================================================
// DOXA v6.6.1 — CENTRAL DE ENSAIOS, INTEGRANTES E INDISPONIBILIDADES (PLANILHA)
// ============================================================================
function getOrCreateDoxaSheet_(ss, sheetName, headers) {
  var sh = ss.getSheetByName(sheetName);
  if (!sh) {
    sh = ss.insertSheet(sheetName);
    sh.appendRow(headers);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  } else if (sh.getLastRow() === 0) {
    sh.appendRow(headers);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sh;
}

function obterDadosEnsaioEquipePlanilha() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var ensaios = {};
    var shEns = ss.getSheetByName('Ensaios');
    if (shEns && shEns.getLastRow() > 1) {
      var rows = shEns.getDataRange().getValues();
      for (var i = 1; i < rows.length; i++) {
        var chave = String(rows[i][0] || '').trim();
        if (!chave) continue;
        var songNotesObj = {};
        try { songNotesObj = JSON.parse(String(rows[i][7] || '{}')); } catch (eN) {}
        ensaios[chave] = {
          dia: String(rows[i][1] || ''),
          culto: String(rows[i][2] || ''),
          tema: String(rows[i][3] || ''),
          vocais: String(rows[i][4] || ''),
          banda: String(rows[i][5] || ''),
          generalNotes: String(rows[i][6] || ''),
          songNotes: songNotesObj,
          updatedAt: Number(rows[i][8]) || Date.now()
        };
      }
    }

    var integrantes = [];
    var shInt = ss.getSheetByName('Integrantes');
    if (shInt && shInt.getLastRow() > 1) {
      var iRows = shInt.getDataRange().getValues();
      for (var j = 1; j < iRows.length; j++) {
        var nome = String(iRows[j][1] || '').trim();
        if (!nome) continue;
        integrantes.push({
          id: Number(iRows[j][0]) || (Date.now() + j),
          nome: nome,
          funcao: String(iRows[j][2] || 'Vocal'),
          whatsapp: String(iRows[j][3] || '')
        });
      }
    }

    var indisponibilidades = [];
    var shInd = ss.getSheetByName('Indisponibilidades');
    if (shInd && shInd.getLastRow() > 1) {
      var uRows = shInd.getDataRange().getValues();
      for (var k = 1; k < uRows.length; k++) {
        var uNome = String(uRows[k][1] || '').trim();
        var uData = String(uRows[k][2] || '').trim();
        if (!uNome || !uData) continue;
        indisponibilidades.push({
          id: Number(uRows[k][0]) || (Date.now() + k),
          nome: uNome,
          data: uData,
          motivo: String(uRows[k][3] || ''),
          criadoEm: String(uRows[k][4] || '')
        });
      }
    }

    return ContentService
      .createTextOutput(JSON.stringify({
        status: 'ok',
        ensaios: ensaios,
        integrantes: integrantes,
        indisponibilidades: indisponibilidades
      }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function salvarEnsaioNaPlanilha(ss, payload) {
  var headers = ['Chave', 'Dia', 'Culto', 'Tema', 'Vocais', 'Banda', 'AnotacoesGerais', 'NotasPorMusicaJSON', 'AtualizadoEm'];
  var sh = getOrCreateDoxaSheet_(ss, 'Ensaios', headers);
  var chave = String(payload.chave || '').trim();
  if (!chave) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: 'Chave vazia' })).setMimeType(ContentService.MimeType.JSON);
  }
  var rowValues = [
    chave,
    String(payload.dia || ''),
    String(payload.culto || ''),
    String(payload.tema || ''),
    String(payload.vocais || ''),
    String(payload.banda || ''),
    String(payload.generalNotes || ''),
    JSON.stringify(payload.songNotes || {}),
    Date.now()
  ];
  var data = sh.getDataRange().getValues();
  var foundRow = -1;
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0] || '').trim() === chave) { foundRow = i + 1; break; }
  }
  if (foundRow > 0) sh.getRange(foundRow, 1, 1, rowValues.length).setValues([rowValues]);
  else sh.appendRow(rowValues);
  return ContentService.createTextOutput(JSON.stringify({ status: 'ok', chave: chave })).setMimeType(ContentService.MimeType.JSON);
}

function salvarIntegranteNaPlanilha(ss, payload) {
  var headers = ['ID', 'Nome', 'Funcao', 'WhatsApp'];
  var sh = getOrCreateDoxaSheet_(ss, 'Integrantes', headers);
  var m = payload.member || {};
  var nome = String(m.nome || '').trim();
  if (!nome) return ContentService.createTextOutput(JSON.stringify({ status: 'error' })).setMimeType(ContentService.MimeType.JSON);
  var rowValues = [Number(m.id) || Date.now(), nome, String(m.funcao || 'Vocal'), String(m.whatsapp || '')];
  var data = sh.getDataRange().getValues();
  var foundRow = -1;
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][1] || '').trim().toLowerCase() === nome.toLowerCase()) { foundRow = i + 1; break; }
  }
  if (foundRow > 0) sh.getRange(foundRow, 1, 1, rowValues.length).setValues([rowValues]);
  else sh.appendRow(rowValues);
  return ContentService.createTextOutput(JSON.stringify({ status: 'ok' })).setMimeType(ContentService.MimeType.JSON);
}

function excluirIntegranteNaPlanilha(ss, payload) {
  var sh = ss.getSheetByName('Integrantes');
  if (!sh) return ContentService.createTextOutput(JSON.stringify({ status: 'ok' })).setMimeType(ContentService.MimeType.JSON);
  var targetId = String(payload.id || '');
  var targetNome = String(payload.nome || '').trim().toLowerCase();
  var data = sh.getDataRange().getValues();
  for (var i = data.length - 1; i >= 1; i--) {
    if ((targetId && String(data[i][0]) === targetId) || (targetNome && String(data[i][1] || '').trim().toLowerCase() === targetNome)) {
      sh.deleteRow(i + 1);
    }
  }
  return ContentService.createTextOutput(JSON.stringify({ status: 'ok' })).setMimeType(ContentService.MimeType.JSON);
}

function salvarIndisponibilidadeNaPlanilha(ss, payload) {
  var headers = ['ID', 'Nome', 'Data', 'Motivo', 'CriadoEm'];
  var sh = getOrCreateDoxaSheet_(ss, 'Indisponibilidades', headers);
  var it = payload.item || {};
  if (!it.nome || !it.data) return ContentService.createTextOutput(JSON.stringify({ status: 'error' })).setMimeType(ContentService.MimeType.JSON);
  sh.appendRow([Number(it.id) || Date.now(), String(it.nome), String(it.data), String(it.motivo || ''), String(it.criadoEm || new Date().toISOString())]);
  return ContentService.createTextOutput(JSON.stringify({ status: 'ok' })).setMimeType(ContentService.MimeType.JSON);
}

function excluirIndisponibilidadeNaPlanilha(ss, payload) {
  var sh = ss.getSheetByName('Indisponibilidades');
  if (!sh) return ContentService.createTextOutput(JSON.stringify({ status: 'ok' })).setMimeType(ContentService.MimeType.JSON);
  var targetId = String(payload.id || '');
  var data = sh.getDataRange().getValues();
  for (var i = data.length - 1; i >= 1; i--) {
    if (String(data[i][0]) === targetId) sh.deleteRow(i + 1);
  }
  return ContentService.createTextOutput(JSON.stringify({ status: 'ok' })).setMimeType(ContentService.MimeType.JSON);
}


// ============================================================================
// FUNÇÕES DA ABA ESCALA MENSAL (DOXA v7.0.8 — PLANILHA ABA "Escalas")
// ============================================================================
function getOrCreateEscalasSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('Escalas');
  if (!sh) {
    sh = ss.insertSheet('Escalas');
    sh.appendRow(['ID', 'Data', 'Culto', 'Tema', 'Funcoes_JSON', 'Obs', 'AtualizadoEm']);
  }
  return sh;
}

function listarEscalasPlanilha() {
  try {
    var sh = getOrCreateEscalasSheet_();
    var rows = sh.getDataRange().getValues();
    var out = [];
    for (var i = 1; i < rows.length; i++) {
      if (!rows[i][0]) continue;
      var funcoes = {};
      try { funcoes = JSON.parse(rows[i][4] || '{}'); } catch (e) {}
      out.push({
        id: String(rows[i][0]),
        data: String(rows[i][1] || ''),
        culto: String(rows[i][2] || ''),
        tema: String(rows[i][3] || ''),
        funcoes: funcoes,
        obs: String(rows[i][5] || '')
      });
    }
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ok', escalas: out }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function salvarEscalaPlanilha(escala) {
  try {
    if (!escala || !escala.id) {
      return ContentService
        .createTextOutput(JSON.stringify({ status: 'error', message: 'Escala inválida' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var sh = getOrCreateEscalasSheet_();
    var rows = sh.getDataRange().getValues();
    var rowData = [
      String(escala.id),
      String(escala.data || ''),
      String(escala.culto || ''),
      String(escala.tema || ''),
      JSON.stringify(escala.funcoes || {}),
      String(escala.obs || ''),
      new Date().toISOString()
    ];
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(escala.id)) {
        sh.getRange(i + 1, 1, 1, rowData.length).setValues([rowData]);
        return ContentService
          .createTextOutput(JSON.stringify({ status: 'ok', updated: true }))
          .setMimeType(ContentService.MimeType.JSON);
      }
    }
    sh.appendRow(rowData);
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ok', created: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function excluirEscalaPlanilha(id) {
  try {
    var sh = getOrCreateEscalasSheet_();
    var rows = sh.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(id)) {
        sh.deleteRow(i + 1);
        break;
      }
    }
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ok' }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
