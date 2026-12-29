// Aba Relatório: enviar prints das OTs fechadas, subir para o Drive do
// técnico, ler os dados e montar o relatório de controle dentro do app.
(function () {
  'use strict';

  var driveToken = null;
  function tokenDrive() {
    if (!driveToken) {
      try {
        var salvo = JSON.parse(localStorage.getItem('driveToken') || 'null');
        if (salvo && salvo.exp > Date.now()) driveToken = salvo.token;
      } catch (e) {}
    }
    return driveToken;
  }
  function guardarTokenDrive(token) {
    driveToken = token;
    localStorage.setItem('driveToken', JSON.stringify({ token: token, exp: Date.now() + 55 * 60 * 1000 }));
  }
  var pastaId = null;
  var registos = [];

  function el(id) { return document.getElementById(id); }
  function estado(id, txt, erro) {
    var e = el(id); if (!e) return;
    e.textContent = txt;
    e.style.color = erro ? '#b3261e' : '';
  }

  // ---------- Interface da aba ----------
  function criarAba() {
    var tabs = document.querySelector('.tabs');
    if (!tabs || el('tab-btn-relatorio')) return;

    var btn = document.createElement('button');
    btn.id = 'tab-btn-relatorio';
    btn.className = 'tab-button';
    btn.type = 'button';
    btn.textContent = '📸 Relatório';
    btn.addEventListener('click', mostrarRelatorio);
    tabs.appendChild(btn);

    var aba = document.createElement('div');
    aba.id = 'aba-relatorio';
    aba.className = 'tab-content';
    aba.innerHTML =
      '<section class="table-section">' +
      '<h2>📸 Relatório — enviar prints das OTs</h2>' +
      '<p>Envia os prints da OT e dos materiais. O app regista tudo e gera o relatório.</p>' +
      '<h3>1. Escolher prints</h3>' +
      '<p>Seleciona os prints na ordem: OT, materiais, OT, materiais…</p>' +
      '<label for="relFicheiros" style="display:block;border:3px dashed #f97316;border-radius:14px;padding:28px 12px;text-align:center;font-size:20px;font-weight:700;cursor:pointer;background:#fff7ed">📸 Tocar para escolher os prints</label>' +
      '<input id="relFicheiros" type="file" accept="image/*" multiple style="display:none">' +
      '<p><button id="relBtnProcessar" type="button" style="width:100%;padding:18px;font-size:20px;font-weight:700;border-radius:12px">📤 Enviar e ler prints</button></p>' +
      '<p id="relEstado"></p>' +
      '<h3>2. Prévia do relatório</h3>' +
      '<div id="relPrevia"><p>Ainda sem prints lidos.</p></div>' +
      '<p><button id="relBtnGuardar" type="button" style="width:100%;padding:20px;font-size:21px;font-weight:800;border-radius:14px;background:#f97316;color:#fff;border:none">💾 Guardar no relatório</button></p>' +
      '<p style="display:flex;gap:10px"><button id="relBtnCsv" type="button" class="btn-secondary" style="flex:1;padding:14px">📊 Baixar Excel</button>' +
      '<button id="relBtnPdf" type="button" class="btn-secondary" style="flex:1;padding:14px">📄 Baixar PDF</button></p>' +
      '<p><button id="relBtnHistorico" type="button" class="btn-secondary" style="width:100%;padding:14px">👁️ Ver relatórios guardados</button></p>' +
      '<p id="relEstadoGuardar"></p>' +
      '</section>';

    var primeira = document.querySelector('.tab-content');
    if (primeira && primeira.parentNode) primeira.parentNode.appendChild(aba);
    else document.body.appendChild(aba);

        el('relBtnProcessar').addEventListener('click', processar);
    el('relBtnGuardar').addEventListener('click', guardar);
    el('relBtnCsv').addEventListener('click', baixarCsv);
    el('relBtnPdf').addEventListener('click', baixarPdf);
    el('relBtnHistorico').addEventListener('click', mostrarHistorico);
    el('relIdioma').value = localStorage.getItem('appIdioma') || 'pt';
    el('relMoeda').value = localStorage.getItem('appMoeda') || '€';
    el('relIdioma').addEventListener('change', function () {
      localStorage.setItem('appIdioma', this.value); aplicarIdiomaMoeda(); if (typeof window.notificarMudancaParaSync === 'function') window.notificarMudancaParaSync('appIdioma');
    });
    el('relMoeda').addEventListener('change', function () {
      localStorage.setItem('appMoeda', this.value); aplicarIdiomaMoeda(); if (typeof window.notificarMudancaParaSync === 'function') window.notificarMudancaParaSync('appMoeda');
    });
    aplicarIdiomaMoeda();
        
  }

  function mostrarRelatorio() {
    document.querySelectorAll('.tab-content').forEach(function (c) { c.classList.remove('active'); });
    document.querySelectorAll('.tab-button').forEach(function (b) { b.classList.remove('active'); });
    el('aba-relatorio').classList.add('active');
    el('tab-btn-relatorio').classList.add('active');
  }

  // ---------- Google Drive ----------
  function driveFetch(url, opcoes) {
    opcoes = opcoes || {};
    opcoes.headers = Object.assign({ Authorization: 'Bearer ' + tokenDrive() }, opcoes.headers || {});
    return fetch(url, opcoes).then(function (r) {
      if (!r.ok) return r.text().then(function (txt) {
        var msg = txt;
        try { msg = JSON.parse(txt).error.message || txt; } catch (e) {}
        throw new Error('Drive ' + r.status + ': ' + msg);
      });
      return r;
    });
  }

  var _pastaPromise = null;
  function garantirPasta() {
    if (pastaId) return Promise.resolve(pastaId);
    if (_pastaPromise) return _pastaPromise;
    var q = encodeURIComponent("name='OTs - prints' and mimeType='application/vnd.google-apps.folder' and trashed=false");
    _pastaPromise = driveFetch('https://www.googleapis.com/drive/v3/files?q=' + q + '&fields=files(id,name,createdTime)&orderBy=createdTime')
      .then(function (r) { return r.json(); })
      .then(function (lista) {
        var pastas = lista.files || [];
        if (pastas.length) {
          pastaId = pastas[0].id;
          localStorage.setItem('drivePastaPrintsId', pastaId); localStorage.setItem('driveLigado', '1');
          // Apagar pastas duplicadas vazias, ficar só com a primeira
          return pastas.slice(1).reduce(function (p, extra) {
            return p.then(function () {
              var q2 = encodeURIComponent("'" + extra.id + "' in parents and trashed=false");
              return driveFetch('https://www.googleapis.com/drive/v3/files?q=' + q2 + '&fields=files(id)')
                .then(function (r) { return r.json(); })
                .then(function (dentro) {
                  if (!dentro.files || !dentro.files.length)
                    return driveFetch('https://www.googleapis.com/drive/v3/files/' + extra.id, { method: 'DELETE' });
                }).catch(function () {});
            });
          }, Promise.resolve()).then(function () { return pastaId; });
        }
        return driveFetch('https://www.googleapis.com/drive/v3/files', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'OTs - prints', mimeType: 'application/vnd.google-apps.folder' })
        }).then(function (r) { return r.json(); })
          .then(function (criada) {
            pastaId = criada.id;
            localStorage.setItem('drivePastaPrintsId', pastaId); localStorage.setItem('driveLigado', '1');
            return pastaId;
          });
      })
      .then(function (id) { _pastaPromise = null; return id; })
      .catch(function (e) { _pastaPromise = null; throw e; });
    return _pastaPromise;
  }

  function verificarDrive() {
    var btn = el('relBtnDrive'); if (!btn) return;
    if (localStorage.getItem('driveLigado') || localStorage.getItem('drivePastaPrintsId')) {
      btn.textContent = '✅ Drive ligado';
      btn.disabled = true;
      estado('relEstadoDrive', 'Drive ligado. Pasta OTs - prints pronta.');
      if (tokenDrive()) garantirPasta().catch(function () {});
      return;
    }
    if (!tokenDrive() && localStorage.getItem('__syncSessionUid')) {
      btn.disabled = false;
      btn.textContent = '🔐 Ligar Google Drive';
      estado('relEstadoDrive', 'Estás ligado com Gmail. Toca em Ligar Google Drive uma vez para criar a pasta OTs - prints.');
      return;
    }
    if (tokenDrive()) {
      btn.textContent = '✅ Drive ligado';
      btn.disabled = true;
      estado('relEstadoDrive', 'Drive ligado com o teu login Google. A criar/verificar a pasta OTs - prints…');
      garantirPasta().then(function () {
        estado('relEstadoDrive', 'Drive ligado. Pasta OTs - prints pronta no teu Drive.');
      }).catch(function (e) {
        
        localStorage.removeItem('driveToken'); driveToken = null; pastaId = null;
        estado('relEstadoDrive', 'Não consegui criar a pasta: ' + e.message, true);
        btn.disabled = false; btn.textContent = '🔐 Ligar Google Drive';
      });
    }
  }

  var _ligandoDrive = false;
  function ligarDrive() {
    if (_ligandoDrive) return;
    _ligandoDrive = true;
    Promise.all([
      import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js')
    ]).then(function (mods) {
      var firebaseConfig = {
        apiKey: 'AIzaSyDrXDix0uoEX6Cw9REZrNY3gMQgBlCLfYQ',
        authDomain: 'ottrabalho-34c3f.firebaseapp.com',
        projectId: 'ottrabalho-34c3f',
        storageBucket: 'ottrabalho-34c3f.firebasestorage.app',
        messagingSenderId: '415192260216',
        appId: '1:415192260216:web:1624289493c64f7b17d78d'
      };
      var app;
      try { app = mods[0].initializeApp(firebaseConfig); }
      catch (e) { app = mods[0].getApp(); }
      var provider = new mods[1].GoogleAuthProvider();
      provider.addScope('https://www.googleapis.com/auth/drive.file');
      return mods[1].signInWithPopup(mods[1].getAuth(app), provider)
        .then(function (res) {
          driveToken = mods[1].GoogleAuthProvider.credentialFromResult(res).accessToken;
          guardarTokenDrive(driveToken);
          return garantirPasta();
        });
    }).then(function () {
      _ligandoDrive = false; localStorage.setItem('driveLigado', '1');
      var btn = el('relBtnDrive');
      if (btn) { btn.textContent = '✅ Drive ligado'; btn.disabled = true; }
      estado('relEstadoDrive', 'Drive ligado. Pasta OTs - prints pronta.');
    }).catch(function (e) {
      _ligandoDrive = false;
      if (!/cancelled-popup|popup-closed/.test(e.message))
        estado('relEstadoDrive', 'Não foi possível ligar o Drive: ' + e.message, true);
    });
  }

  function subirParaDrive(ficheiro) {
    return garantirPasta().then(function (id) {
      var form = new FormData();
      form.append('metadata', new Blob([JSON.stringify({ name: ficheiro.name, parents: [id] })], { type: 'application/json' }));
      form.append('file', ficheiro);
      return driveFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', { method: 'POST', body: form });
    });
  }

  function apagarPrints() {
    if (!tokenDrive()) {
      estado('relEstadoApagar', 'A ligar o Drive para apagar…');
      ligarDrive();
      var tentativas = 0;
      var iv = setInterval(function () {
        tentativas++;
        if (tokenDrive()) { clearInterval(iv); apagarPrints(); }
        else if (tentativas > 60) clearInterval(iv);
      }, 1000);
      return;
    }
    estado('relEstadoApagar', 'A apagar prints do Drive…');
    if (!confirm('Apagar todos os prints da pasta OTs - prints?')) return;
    estado('relEstadoApagar', 'A apagar prints do Drive…');
    var qPastas = encodeURIComponent("name='OTs - prints' and mimeType='application/vnd.google-apps.folder' and trashed=false");
    driveFetch('https://www.googleapis.com/drive/v3/files?q=' + qPastas + '&fields=files(id,name)&pageSize=100')
      .then(function (r) { return r.json(); })
      .then(function (pastas) {
        var ids = (pastas.files || []).map(function (f) { return f.id; });
        if (!ids.length) throw new Error('Pasta OTs - prints não encontrada no Drive.');
        return ids.reduce(function (p, id) {
          return p.then(function (total) {
            var q = encodeURIComponent("'" + id + "' in parents and trashed=false");
            return driveFetch('https://www.googleapis.com/drive/v3/files?q=' + q + '&fields=files(id,name)&pageSize=1000')
              .then(function (r) { return r.json(); })
              .then(function (lista) {
                var ficheiros = lista.files || [];
                return ficheiros.reduce(function (pp, f) {
                  return pp.then(function () {
                    return driveFetch('https://www.googleapis.com/drive/v3/files/' + f.id, { method: 'DELETE' });
                  });
                }, Promise.resolve()).then(function () { return total + ficheiros.length; });
              });
          });
        }, Promise.resolve(0));
      })
      .then(function (n) {
        estado('relEstadoApagar', '✅ Prints apagados: ' + n + '. Pasta renovada.');
        alert('Prints apagados: ' + n);
      })
      .catch(function (e) {
        estado('relEstadoApagar', 'Erro ao apagar: ' + e.message, true);
        alert('Erro ao apagar prints: ' + e.message);
      });
  }

  // ---------- Leitura dos prints (regras do controle) ----------
  var TITULOS = [
    [/ORANGE\s+VISITAS/i, 'Avaria'], [/ORANGE\s+ACTUACIONES/i, 'Instalação'],
    [/M[ÁA]S\s*M[ÓO]VIL\s+[ÓO]RDENES/i, 'Instalação'], [/M[ÁA]S\s*M[ÓO]VIL\s+AVER[ÍI]A/i, 'Avaria'],
    [/TELECABLE\s+[ÓO]RDENES/i, 'Instalação'], [/TELECABLE\s+AVER[ÍI]A/i, 'Avaria'], [/[ÓO]RDENES/i, 'Instalação'], [/AVER[ÍI]A/i, 'Avaria'], [/VISITAS/i, 'Avaria'], [/ACTUACIONES/i, 'Instalação']
  ];

  function categoriaEquipamento(nome) {
    var n = nome.toLowerCase();
    if (/mando|control remoto/.test(n)) return null; // mando vai para materiais
    if (/extensi[óo]n wifi|repetidor|repetido|extensor|repeater|mesh/.test(n)) return 'Mesh';
    if (/tarjeta|sim\s*4g|mm\s*b2c/.test(n)) return 'Chip';
    if (/\bstb\b|deco|4k|android|kaon|infinit[oy]|caid/.test(n)) return 'Deco';
    if (/router|\bont\b|\bonu\b|arcadyan|livebox|neba/.test(n)) return 'Router';
    return null;
  }

  function extrairOT(texto, doTopo) {
    var tipo = '';
    for (var i = 0; i < TITULOS.length; i++) {
      if (TITULOS[i][0].test(texto)) { tipo = TITULOS[i][1]; break; }
    }
    texto = texto.replace(/central[^\n]*/gi, '').replace(/tel[eé]fono[^\n]*/gi, '');
    // Número da OT na faixa laranja: a leitura troca letras parecidas
    // (WD lido WO/W0, 0 lido O, 1 lido l/I). Aceitar essas trocas e
    // separadores variados, normalizando para o formato certo.
    var ot = '';
    var otM = texto.match(/\b(W[DO0]|MYS[I1]M|MFTT\s?H|FTT\s?H|A\s?T\s?C)([\s_\-.:]*)([0-9OQIl]{5,})\b/i);
    if (otM) {
      var prefixo = otM[1].replace(/\s+/g, '').toUpperCase()
        .replace(/^W[O0]$/, 'WD').replace('MYS1M', 'MYSIM');
      var digitos = otM[3].replace(/[OQ]/gi, '0').replace(/[Il]/g, '1');
      // Manter o número completo com prefixo, como no Coliseo
      // (ATC, MYSIM, MFTTH, WD): nunca guardar só os dígitos.
      ot = (prefixo === 'WD' || prefixo === 'MYSIM' || otM[2])
        ? prefixo + '_' + digitos : prefixo + digitos;
    } else {
      var numM = texto.match(/\b(\d{6,})\s*\.\s*-\s*(\d+)\b/) ||
        texto.match(/\b(\d{7,})\s*[-.]\s*(\d)\b/);
      if (numM) ot = numM[1] + '.-' + numM[2];
      else if (doTopo) {
        // No topo, número longo sozinho é o da OT (a Central já saiu)
        var solto = texto.match(/\b\d{7,}\b/);
        if (solto) ot = solto[0];
      }
    }
    var cita = texto.match(/cita[^0-9]{0,40}(\d{2})[\/-](\d{2})[\/-](\d{4})/i);
    var qualquer = texto.match(/(\d{2})[\/-](\d{2})[\/-](\d{4})/);
    var m = cita || qualquer;
    return { ot: ot, tipo: tipo, dataOrdem: m ? m[1] + '/' + m[2] + '/' + m[3] : '' };
  }

  function extrairMateriais(texto) {
    var equipamentos = [], materiais = [], equipamentosDetalhe = [];
    function adicionarEquipamento(serial, categoria) {
      if (!serial) return;
      if (equipamentos.indexOf(serial) < 0) equipamentos.push(serial);
      if (!equipamentosDetalhe.some(function (e) { return e.serial === serial; }))
        equipamentosDetalhe.push({ serial: serial, categoria: categoria || '' });
    }
    var linhas = texto.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    function serialDe(linha) {
      // Serial/MAC pode começar por letras (ARLT54673676) ou por números
      // (101081F6E786, MAC da ONT ZTE; 237027351935, serial do Deco):
      // é a linha abaixo da descrição, sozinha no cartão. Token dentro
      // da descrição costuma ser o modelo (SAGEMCOM DCTIW3930, ZTE
      // F6640) e nunca pode ganhar da linha do serial: embutido na
      // descrição só conta token longo (10+), e a linha sozinha tem
      // prioridade (ver serialForteDe).
      // MAC com separadores (10:10:81:F6:E7:86) entra sem separadores.
      var texto = String(linha || '').trim();
      var mac = texto.match(/(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}/);
      if (mac) return mac[0].replace(/[:-]/g, '').toUpperCase();
      var tokens = texto.match(/[A-Za-z0-9]{8,}/g) || [];
      for (var t = 0; t < tokens.length; t++) {
        var sozinho = tokens[t] === texto;
        if (/^\d{9,}$/.test(tokens[t])) return tokens[t];
        if (/[A-Za-z]/.test(tokens[t]) && /\d/.test(tokens[t]) &&
            (sozinho || tokens[t].length >= 10)) return tokens[t].toUpperCase();
      }
      var comHifen = texto.match(/[A-Za-z0-9]+(?:-[A-Za-z0-9]+)+/g) || [];
      for (var h = 0; h < comHifen.length; h++) {
        var limpo = comHifen[h].replace(/-/g, '');
        if (limpo.length >= 10 && /[A-Za-z]/.test(limpo) && /\d/.test(limpo)) return limpo.toUpperCase();
      }
      return '';
    }
    function serialForteDe(linha) {
      // Linha que é só o serial/MAC (abaixo da descrição do cartão).
      var texto = String(linha || '').trim();
      var serial = serialDe(texto);
      return serial && (serial === texto.toUpperCase() ||
        /^(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$/.test(texto)) ? serial : '';
    }
    function linhaIgnorada(linha) {
      return /materiales de la actuaci|eliminar material|^unidades\b/i.test(linha || '');
    }
    // Cada cartão da foto termina em "Unidades: N". Agrupar por cartão
    // apanha o item qualquer que seja a ordem em que a leitura devolve
    // código e descrição (código antes, depois ou em linha separada):
    // com serial/MAC entra como equipamento, o resto entra como material.
    if (/unidades/i.test(texto)) {
      var grupos = [], grupo = [];
      linhas.forEach(function (linha) {
        if (/materiales de la actuaci/i.test(linha)) return;
        if (/^unidades\b/i.test(linha) || /\bunidades\s*:/i.test(linha)) {
          var antes = linha.replace(/\bunidades\s*:\s*\d+.*$/i, '').trim();
          if (antes && !/^eliminar material$/i.test(antes)) grupo.push(antes);
          if (grupo.length) grupos.push(grupo);
          grupo = [];
          return;
        }
        if (/^eliminar material$/i.test(linha)) return;
        grupo.push(linha.replace(/eliminar material/gi, '').trim());
      });
      if (grupo.length) grupos.push(grupo);
      for (var g = 0; g < grupos.length; g++) {
        var item = grupos[g].filter(Boolean);
        if (!item.length) continue;
        if (item.some(function (l) { return /^aviso/i.test(l); })) break;
        var categoriaItem = '';
        // Mando é material mesmo que a descrição diga "DECO 4K".
        if (!item.some(function (l) { return /mando|control remoto/i.test(l); }))
          item.forEach(function (l) { if (!categoriaItem) categoriaItem = categoriaEquipamento(l) || ''; });
        var serialItem = '';
        // Primeiro a linha do serial sozinha; só sem ela é que um token
        // embutido na descrição pode contar (modelo não é serial).
        item.forEach(function (l) { if (!serialItem) serialItem = serialForteDe(l); });
        if (!serialItem) item.forEach(function (l) { if (!serialItem) serialItem = serialDe(l); });
        if (categoriaItem) {
          adicionarEquipamento(serialItem, categoriaItem);
          continue;
        }
        var codigoItem = (item.join(' ').match(/\b(\d{5,7})\b/) || [])[1] || '';
        var descricaoItem = item.join(' ')
          .replace(codigoItem, '').replace(/\s+/g, ' ')
          .replace(/^[-—\s]+|[-—\s]+$/g, '').trim();
        var materialItem = codigoItem
          ? (descricaoItem ? codigoItem + ' — ' + descricaoItem : codigoItem)
          : descricaoItem;
        if (materialItem && materiais.indexOf(materialItem) < 0) materiais.push(materialItem);
      }
      return { equipamentos: equipamentos, materiais: materiais, equipamentosDetalhe: equipamentosDetalhe };
    }
    for (var i = 0; i < linhas.length; i++) {
      var linha = linhas[i];
      if (/^aviso/i.test(linha)) break; // equipamento autorizado não conta
      if (linhaIgnorada(linha)) continue;
      var cat = categoriaEquipamento(linha);
      if (cat) {
        var serial = serialForteDe(linhas[i + 1]) ||
          (!linhaIgnorada(linhas[i + 1]) ? serialForteDe(linhas[i + 2]) : '') ||
          serialDe(linha) || serialDe(linhas[i + 1]);
        if (!serial && !linhaIgnorada(linhas[i + 1])) serial = serialDe(linhas[i + 2]);
        if (serial) {
          adicionarEquipamento(serial, cat);
          if (serialDe(linhas[i + 1]) === serial) i++;
        }
        continue;
      }
      var codigo = linha.match(/^(\d{5,7})\b\s*[-—]?\s*(.*)$/);
      if (codigo) {
        var descricao = codigo[2]
          .replace(/eliminar material/gi, '').replace(/unidades\s*:\s*\d+/gi, '')
          .replace(/\s*\(\d+\)\s*$/, '').trim();
        while (i + 1 < linhas.length) {
          var seguinte = linhas[i + 1];
          if (/^aviso/i.test(seguinte) || linhaIgnorada(seguinte) ||
              categoriaEquipamento(seguinte) || /^\d{5,7}\b/.test(seguinte) ||
              serialDe(seguinte) === seguinte.toUpperCase()) break;
          descricao = (descricao + ' ' + seguinte).trim();
          i++;
        }
        materiais.push(descricao ? codigo[1] + ' — ' + descricao : codigo[1]);
      } else if (/mando|control remoto/i.test(linha)) {
        materiais.push(linha.replace(/\s*\(\d+\)\s*$/, ''));
      }
    }
    return { equipamentos: equipamentos, materiais: materiais, equipamentosDetalhe: equipamentosDetalhe };
  }

  function dataPrint(ficheiro) {
    var d = new Date(ficheiro.lastModified || Date.now());
    function p(n) { return String(n).padStart(2, '0'); }
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
  }


  function lerTopo(ficheiro) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        var canvas = document.createElement('canvas');
        canvas.width = img.width * 2;
        canvas.height = Math.round(img.height * 0.28) * 2;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, img.width, img.height * 0.28, 0, 0, canvas.width, canvas.height);
        function reconhecer(cnv) {
          return new Promise(function (res2) {
            cnv.toBlob(function (blob) {
              if (!blob) return res2('');
              window.Tesseract.recognize(blob, 'spa').then(function (res) {
                res2((res.data && res.data.text) || '');
              }).catch(function () { res2(''); });
            });
          });
        }
        reconhecer(canvas).then(function (texto1) {
          // O número vai a preto sobre a faixa laranja: uma segunda
          // leitura só com os pixels pretos (texto) sobre branco
          // isola o número da faixa e do cartão verde.
          try {
            var dados = ctx.getImageData(0, 0, canvas.width, canvas.height);
            var px = dados.data;
            for (var k = 0; k < px.length; k += 4) {
              var v = Math.max(px[k], px[k + 1], px[k + 2]) < 120 ? 0 : 255;
              px[k] = px[k + 1] = px[k + 2] = v;
            }
            ctx.putImageData(dados, 0, 0);
          } catch (e) {}
          reconhecer(canvas).then(function (texto2) {
            resolve(texto1 + '\n' + texto2);
          });
        });
      };
      img.onerror = function () { resolve(''); };
      img.src = URL.createObjectURL(ficheiro);
    });
  }

  function processar() {
    var ficheiros = Array.prototype.slice.call(el('relFicheiros').files)
      .sort(function (a, b) { return a.name.localeCompare(b.name); });
    if (!ficheiros.length) return estado('relEstado', 'Escolhe primeiro os prints.', true);
    if (!window.Tesseract) return estado('relEstado', 'Leitor de prints ainda a carregar, tenta de novo.', true);
    registos = [];
    var materiaisSemOT = false;
    var cadeia = Promise.resolve();
    ficheiros.forEach(function (ficheiro, i) {
      cadeia = cadeia.then(function () {
        estado('relEstado', 'A processar print ' + (i + 1) + ' de ' + ficheiros.length + '…');
        var subir = Promise.resolve();
        return subir.then(function () {
          return window.Tesseract.recognize(ficheiro, 'spa');
        }).then(function (res) {
          var texto = (res.data && res.data.text) || '';
          if (!/materiales de la actuaci/i.test(texto)) {
            var dados = extrairOT(texto);
            if (!dados.ot) {
              return lerTopo(ficheiro).then(function (topo) {
                var d2 = extrairOT(topo, true);
                if (d2.ot) dados.ot = d2.ot;
                if (!dados.tipo && d2.tipo) dados.tipo = d2.tipo;
                if (!dados.ot) {
                  // Último recurso: o técnico escreve o número, para o
                  // print sozinho nunca ficar sem adicionar.
                  var manual = prompt('Não li o número da OT neste print. Escreve o número da OT:', '');
                  if (manual && manual.trim()) dados.ot = manual.trim().toUpperCase();
                }
                registos.push({
                  dataPrint: dataPrint(ficheiro), dataOrdem: dados.dataOrdem,
                  ot: dados.ot, tipo: dados.tipo, equipamentos: [], materiais: [], equipamentosDetalhe: []
                });
              });
            }
            registos.push({
              dataPrint: dataPrint(ficheiro), dataOrdem: dados.dataOrdem,
              ot: dados.ot, tipo: dados.tipo, equipamentos: [], materiais: [], equipamentosDetalhe: []
            });
          } else {
            var mat = extrairMateriais(texto);
            if (registos.length) {
              var ultimo = registos[registos.length - 1];
              ultimo.equipamentos.push.apply(ultimo.equipamentos, mat.equipamentos);
              ultimo.materiais.push.apply(ultimo.materiais, mat.materiais);
              ultimo.equipamentosDetalhe = (ultimo.equipamentosDetalhe || [])
                .concat(mat.equipamentosDetalhe || []);
            } else {
              // Foto só de materiais/equipamentos, sem a foto da OT neste
              // envio: entra na última OT registada, em vez de ser ignorada.
              var guardados = guardadosAtuais();
              var ordens = JSON.parse(localStorage.getItem('ordensTrabalho') || '[]');
              var ultima = guardados[guardados.length - 1] || ordens[ordens.length - 1];
              if (ultima && (ultima.ot || ultima.numeroOT)) {
                registos.push({
                  dataPrint: dataPrint(ficheiro),
                  dataOrdem: ultima.dataOrdem || '',
                  ot: ultima.ot || ultima.numeroOT,
                  tipo: ultima.tipo || ultima.tipoTrabalho || '',
                  equipamentos: mat.equipamentos, materiais: mat.materiais,
                  equipamentosDetalhe: mat.equipamentosDetalhe || []
                });
              } else {
                materiaisSemOT = true;
              }
            }
          }
        });
      });
    });
    cadeia.then(function () {
      mostrar();
      if (materiaisSemOT && !registos.length) {
        estado('relEstado', 'Foto de materiais sem OT registada ainda. Envia primeiro a foto da OT, ou as duas juntas.', true);
        return;
      }
      estado('relEstado', 'Prints lidos e registados no app. PDF/Excel prontos abaixo.');
      guardar();
    }).catch(function (e) { estado('relEstado', 'Erro: ' + e.message, true); });
  }


  var TRADUCOES = {
    es: { 'Ordens de Trabalho': 'Órdenes de Trabajo', 'Logística Diária': 'Logística Diaria',
      'Almoxarifado': 'Almacén', 'Análise': 'Análisis', 'Comparação de Ordens por Mês':'Comparación de Órdenes por Mes', 'Comparação Mensal':'Comparación Mensual', 'Diferença':'Diferencia', 'Valor':'Valor', 'Mês':'Mes', 'Limpar':'Limpiar', 'Comparar Meses':'Comparar Meses', 'Relatório': 'Informe',
      'Guardar no relatório': 'Guardar en el informe', 'Baixar Excel': 'Descargar Excel',
      'Baixar PDF': 'Descargar PDF', 'Ver relatórios guardados': 'Ver informes guardados',
      'Enviar e ler prints': 'Enviar y leer capturas', 'Tocar para escolher os prints': 'Tocar para elegir las capturas',
      'Prévia do relatório': 'Vista previa del informe', 'Equipamentos': 'Equipos', 'Materiais': 'Materiales' },
    en: { 'Ordens de Trabalho': 'Work Orders', 'Logística Diária': 'Daily Logistics',
      'Almoxarifado': 'Warehouse', 'Análise': 'Analysis', 'Relatório': 'Report',
      'Guardar no relatório': 'Save to report', 'Baixar Excel': 'Download Excel',
      'Baixar PDF': 'Download PDF', 'Ver relatórios guardados': 'View saved reports',
      'Enviar e ler prints': 'Send and read screenshots', 'Tocar para escolher os prints': 'Tap to choose screenshots',
      'Prévia do relatório': 'Report preview', 'Equipamentos': 'Equipment', 'Materiais': 'Materials' }
  };
  function aplicarIdiomaMoeda() {
    var idioma = localStorage.getItem('appIdioma') || localStorage.getItem('relIdioma') || 'pt';
    var moeda = localStorage.getItem('appMoeda') || '€';
    var mapa = TRADUCOES[idioma] || {};
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    var nos = [];
    while (walker.nextNode()) nos.push(walker.currentNode);
    nos.forEach(function (no) {
      if (!no._original) no._original = no.textContent;
      var texto = no._original;
      Object.keys(mapa).forEach(function (pt) { texto = texto.split(pt).join(mapa[pt]); });
      texto = texto.split('€').join(moeda).split('R$').join(moeda);
      if (texto !== no.textContent) no.textContent = texto;
    });
  }
  new MutationObserver(function () { aplicarIdiomaMoeda(); }).observe(document.body, { childList: true, subtree: true, characterData: true });

  function mostrar() {
    el('relPrevia').innerHTML = registos.map(function (r) {
      return '<div style="border:1px solid #d7dee5;border-radius:12px;padding:14px;margin:10px 0;background:#f8fafc">' +
        '<div style="font-size:19px;font-weight:800">OT ' + (r.ot || '—') + (r.tipo ? ' · ' + r.tipo : '') + '</div>' +
        '<div>📅 Print: <strong>' + r.dataPrint + '</strong> · Ordem: <strong>' + (r.dataOrdem || '—') + '</strong></div>' +
        '<div style="margin-top:8px">📦 <strong>Equipamentos</strong><br>' +
        (r.equipamentos.length ? r.equipamentos.map(limparEquipamento).join('<br>') : '—') + '</div>' +
        '<div style="margin-top:8px">🧰 <strong>Materiais</strong><br>' +
        (r.materiais.length ? r.materiais.map(function (m) { return String(m).replace(/\s*\(\d+\)\s*$/, ''); }).join('<br>') : '—') + '</div></div>';
    }).join('') || '<p>Ainda sem prints lidos.</p>';
  }
  function registoVazio(r) {
    var semOT = !String(r.ot || '').trim() || String(r.ot).trim() === '-';
    var semEquip = !String(r.equipamentos || '').trim() || String(r.equipamentos).trim() === '—';
    var semMat = !String(r.materiais || '').trim() || String(r.materiais).trim() === '—';
    return semOT && semEquip && semMat;
  }
  function mesDoRegisto(r) {
    var m = String(r.dataOrdem || '').match(/(\d{2})\/(\d{4})$/) ||
      String(r.dataPrint || '').match(/(\d{2})\/(\d{4})$/);
    return m ? m[2] + '-' + m[1] : 'sem-data';
  }
  function guardadosAtuais() {
    // Backup só entra se a chave principal nem existir. Lista principal
    // vazia pode ser apagamento legítimo/sincronizado: o backup velho não
    // pode ressuscitar registos antigos.
    var bruto = localStorage.getItem('controlePrints');
    var guardados = bruto === null
      ? JSON.parse(localStorage.getItem('controlePrintsBackup') || '[]')
      : JSON.parse(bruto || '[]');
    var apagados = {};
    JSON.parse(localStorage.getItem('controlePrintsApagados') || '[]').forEach(function (ot) {
      apagados[normOT(ot)] = true;
    });
    // Tombstone da ordem apagada em Ordens de Trabalho: o print antigo
    // também fica fora do relatório/PDF. Print reimportado depois da
    // exclusão tem guardadoEm novo e revive.
    var tombstones = [];
    try { tombstones = JSON.parse(localStorage.getItem('ordensApagadas') || '[]'); } catch (e) {}
    function printApagado(r) {
      var numero = normOT(r.ot || r.numeroOT);
      var guardadoMs = Date.parse(r.guardadoEm || '');
      return tombstones.some(function (t) {
        if (!t || !t.numeroOT || t.numeroOT !== numero) return false;
        var apagadoMs = Date.parse(t.apagadoEm || '');
        return Number.isNaN(guardadoMs) || Number.isNaN(apagadoMs) || guardadoMs <= apagadoMs;
      });
    }
    guardados = guardados.filter(function (r) {
      if (registoVazio(r) || printApagado(r)) return false;
      if (!apagados[normOT(r.ot || r.numeroOT)]) return true;
      // Reimportação posterior à exclusão revive mesmo com o registo
      // antigo em controlePrintsApagados ainda por sincronizar.
      var guardadoMs = Date.parse(r.guardadoEm || '');
      return !Number.isNaN(guardadoMs) && tombstones.some(function (t) {
        return t && t.numeroOT === normOT(r.ot || r.numeroOT) &&
          guardadoMs > (Date.parse(t.apagadoEm || '') || 0);
      });
    });
    guardados.forEach(function (r) {
      r.dataOrdem = String(r.dataOrdem || '').replace(/^(\d{2})T[\d:]+\//, '$1/');
      r.dataPrint = String(r.dataPrint || '').replace(/^(\d{2})T[\d:]+\//, '$1/');
    });
    return guardados;
  }
  function mostrarHistorico() {
    var guardados = guardadosAtuais();
    var antigo = el('relModalHistorico');
    if (antigo) antigo.remove();
    var modal = document.createElement('div');
    modal.id = 'relModalHistorico';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;overflow:auto;padding:16px';
    var meses = Array.from(new Set(guardados.map(mesDoRegisto))).sort(function (a, b) {
      if (a === 'sem-data') return 1;
      if (b === 'sem-data') return -1;
      return b.localeCompare(a);
    });
    var mesAtual = new Date().toISOString().slice(0, 7);
    var mesSel = (window._mesRelatorio && meses.indexOf(window._mesRelatorio) >= 0)
      ? window._mesRelatorio
      : (meses.indexOf(mesAtual) >= 0 ? mesAtual : (meses[0] || ''));
    window._mesRelatorio = mesSel;
    var visiveis = guardados.map(function (r, i) { return { r: r, i: i }; }).filter(function (x) {
      return mesDoRegisto(x.r) === mesSel;
    });
    modal.innerHTML = '<div style="background:#fff;border-radius:14px;padding:14px;max-width:640px;margin:16px auto;font-size:14px">' +
      '<p style="font-size:18px;font-weight:700">📅 Mês <select id="relMes" style="font-size:19px;padding:12px 16px;border-radius:10px;width:60%">' + meses.map(function (m) {
        return '<option value="' + m + '"' + (m === mesSel ? ' selected' : '') + '>' + m + '</option>';
      }).join('') + '</select> <button id="relApagarMes">🗑️ Apagar todos deste mês</button></p>' +
      '<h3>Relatórios guardados (' + visiveis.length + ')</h3>' +
      (visiveis.map(function (x) { var r = x.r, i = x.i;
        return '<div style="border:1px solid #d7dee5;border-radius:10px;padding:12px;margin:10px 0">' +
          '<strong>OT ' + r.ot + '</strong> · ' + (r.tipo || '') + '<br>' +
          'Print: ' + r.dataPrint + ' · Ordem: ' + r.dataOrdem + '<br>' +
          'Equipamentos: ' + String(r.equipamentos).replace(/\n/g, '<br>') + '<br>' +
          'Materiais: ' + String(r.materiais).replace(/\n/g, '<br>') + '<br>' +
          '<button data-editar="' + i + '">✏️ Editar</button> ' +
          '<button data-apagar="' + i + '">🗑️ Apagar</button></div>';
      }).join('') || '<p>Ainda não há relatórios guardados.</p>') +
      '<p><button id="relAdicionarManual">➕ Adicionar manual</button> ' +
      '<button id="relFecharHistorico">Fechar</button></p></div>';
    document.body.appendChild(modal);
    function salvarLista() {
      localStorage.setItem('controlePrints', JSON.stringify(guardados)); localStorage.setItem('controlePrintsBackup', JSON.stringify(guardados));
      localStorage.setItem('__syncLocalUpdatedAt', new Date().toISOString());
      localStorage.setItem('__syncDirty', '1');
      if (typeof window.notificarMudancaParaSync === 'function') {
        try { window.notificarMudancaParaSync('relatorio-guardados'); } catch (e) {}
      }
      modal.remove(); mostrarHistorico();
    }
    modal.querySelector('#relFecharHistorico').addEventListener('click', function () { modal.remove(); });
    var selMes = modal.querySelector('#relMes');
    if (selMes) selMes.addEventListener('change', function () {
      window._mesRelatorio = this.value; modal.remove(); mostrarHistorico();
    });
    var btnMes = modal.querySelector('#relApagarMes');
    if (btnMes) btnMes.addEventListener('click', function () {
      if (!confirm('Apagar todos os relatórios deste mês? Os outros meses ficam.')) return;
      guardados = guardados.filter(function (r) {
        return mesDoRegisto(r) !== mesSel;
      });
      var ap2 = JSON.parse(localStorage.getItem('controlePrintsApagados') || '[]');
      visiveis.forEach(function (x) { ap2.push(String(x.r.ot).toUpperCase()); });
      localStorage.setItem('controlePrintsApagados', JSON.stringify(ap2));
      salvarLista();
    });
    modal.querySelector('#relAdicionarManual').addEventListener('click', function () {
      var ot = prompt('Número da OT:'); if (!ot) return;
      guardados.push({
        dataPrint: prompt('Data do print (DD/MM/AAAA):', '') || '',
        dataOrdem: prompt('Data na ordem (DD/MM/AAAA):', '') || '',
        ot: ot, tipo: prompt('Tipo (Instalação/Avaria):', '') || '',
        equipamentos: prompt('Equipamentos (serial):', '') || '—',
        materiais: prompt('Materiais:', '') || '—',
        guardadoEm: new Date().toISOString()
      });
      salvarLista();
    });
    modal.querySelectorAll('[data-apagar]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!confirm('Apagar este relatório guardado?')) return;
        var removido = guardados.splice(parseInt(btn.getAttribute('data-apagar'), 10), 1)[0];
        var ap = JSON.parse(localStorage.getItem('controlePrintsApagados') || '[]');
        if (removido) ap.push(String(removido.ot).toUpperCase());
        localStorage.setItem('controlePrintsApagados', JSON.stringify(ap));
        salvarLista();
      });
    });
    modal.querySelectorAll('[data-editar]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var r = guardados[parseInt(btn.getAttribute('data-editar'), 10)];
        r.ot = prompt('Número da OT:', r.ot) || r.ot;
        r.tipo = prompt('Tipo:', r.tipo || '') || r.tipo;
        r.dataOrdem = prompt('Data na ordem:', r.dataOrdem || '') || r.dataOrdem;
        r.equipamentos = prompt('Equipamentos (serial):', r.equipamentos || '') || r.equipamentos;
        r.materiais = prompt('Materiais:', r.materiais || '') || r.materiais;
        salvarLista();
      });
    });
  }

  function lerTabela() {
    return registos.map(function (r) {
      return [r.dataPrint, r.dataOrdem, r.ot, r.tipo,
        r.equipamentos.join('\n') || '—', r.materiais.join('\n') || '—',
        r.equipamentosDetalhe || []];
    });
  }

  function normOT(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function otDuplicada(ot, lista) {
    var n = normOT(ot); if (!n) return false;
    return lista.some(function (o) {
      var m = normOT(o.numeroOT || o.ot);
      if (!m) return false;
      if (m === n) return true;
      return n.length >= 6 && m.length >= 6 && n.slice(0, -1) === m.slice(0, -1);
    });
  }
  function dataISO(br) {
    var m = String(br || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
    return m ? m[3] + '-' + m[2] + '-' + m[1] : new Date().toISOString().slice(0, 10);
  }
  function debitarAlmoxarifado(materiaisTexto, equipamentosTexto) {
    var estoque = JSON.parse(localStorage.getItem('materiaisEstoque') || '[]');
    if (!estoque.length) return 0;
    var debitados = 0;
    String(materiaisTexto + '\n' + equipamentosTexto).split('\n').forEach(function (linha) {
      var qtd = parseInt((linha.match(/\((\d+)\)\s*$/) || [])[1] || '1', 10);
      var codigo = (linha.match(/^\d{5,}/) || [])[0] || '';
      var item = estoque.find(function (e) {
        var nome = String(e.nome || '').toLowerCase();
        return (codigo && nome.indexOf(codigo) >= 0) ||
          (nome.length > 3 && linha.toLowerCase().indexOf(nome) >= 0);
      });
      if (item) { item.quantidade = Math.max(0, (item.quantidade || 0) - qtd); debitados++; }
    });
    if (debitados) localStorage.setItem('materiaisEstoque', JSON.stringify(estoque));
    return debitados;
  }


  function materiaisObjetos(texto) {
    if (!texto || texto === '—') return [];
    return texto.split('\n').filter(Boolean).map(function (linha) {
      return { nome: linha.replace(/\s*\(\d+\)\s*$/, ''),
        quantidade: parseInt((linha.match(/\((\d+)\)\s*$/) || [])[1] || '1', 10), seriais: [] };
    });
  }
  function limparEquipamento(item) {
    return String(typeof item === 'object' && item ? (item.mac || item.serial || '') : item).replace(/^(Router|Deco|Mesh|Chip)\s*[—-]\s*/i, '').replace(/\s*\(\d+\)\s*$/, '');
  }
  function unirUnicos(atuais, texto) {
    var lista = Array.isArray(atuais) ? atuais.map(limparEquipamento) : [];
    if (texto && texto !== '—') texto.split('\n').forEach(function (item) {
      item = limparEquipamento(item); if (item && lista.indexOf(item) < 0) lista.push(item);
    });
    return lista;
  }
  function unirMateriais(atuais, texto) {
    var lista = Array.isArray(atuais) ? atuais.slice() : [];
    function chave(nome) {
      var codigo = String(nome || '').match(/^\d{5,7}\b/);
      return codigo ? codigo[0] : String(nome || '').toLowerCase();
    }
    materiaisObjetos(texto).forEach(function (novo) {
      if (!lista.some(function (m) { return chave(m.nome || m) === chave(novo.nome); })) lista.push(novo);
    });
    return lista;
  }

  function guardar() {
    var linhas = lerTabela();
    if (!linhas.length) return estado('relEstadoGuardar', 'Nada para guardar ainda.', true);
    
    var guardados = guardadosAtuais();
    var ordens = JSON.parse(localStorage.getItem('ordensTrabalho') || '[]');
    var importadas = 0, duplicadas = 0, debitados = 0, semOT = 0, mesImportado = '';
    linhas.forEach(function (l) {
      // Foto onde não se leu o número da OT não cria registo vazio
      if (!String(l[2] || '').trim()) { semOT++; return; }
      var jaRelatorio = guardados.some(function (g) { return normOT(g.ot) === normOT(l[2]); });
      var existente = ordens.find(function (o) { return otDuplicada(l[2], [o]); });
      if (!mesImportado) mesImportado = existente
        ? String(existente.data || '').slice(0, 7)
        : dataISO(l[1] || l[0]).slice(0, 7);
      var categoriasNovos = {};
      (l[6] || []).forEach(function (e) { if (e.serial) categoriasNovos[e.serial] = e.categoria || ''; });
      if (existente) {
        // OT já criada: completa só o que falta (equipamentos/materiais)
        existente.equipamentos = unirUnicos(existente.equipamentos, l[4]);
        existente.equipamentosCategorias = Object.assign(
          {}, existente.equipamentosCategorias || {}, categoriasNovos);
        existente.materiaisUsados = unirMateriais(existente.materiaisUsados, l[5]);
        existente.observacoes = String(existente.observacoes || '')
          .replace(/\s*Importada do print em [^.]*\.[^.]*\./g, '')
          .replace(/\s*Equipamentos\/materiais do print[^|]*\|[^ ]*/g, '').trim();
        var reg = guardados.find(function (g) { return normOT(g.ot) === normOT(l[2]); });
        if (reg) {
          // Juntar ao que já estava guardado, sem apagar equipamentos/materiais anteriores
          var equipGuardados = String(reg.equipamentos || '').split('\n')
            .filter(function (e) { return e && e !== '—'; });
          reg.equipamentos = unirUnicos(equipGuardados, l[4]).join('\n') || '—';
          var matGuardados = String(reg.materiais || '').split('\n')
            .filter(function (m) { return m && m !== '—'; })
            .map(function (m) { return { nome: m }; });
          reg.materiais = unirMateriais(matGuardados, l[5])
            .map(function (m) { return m.nome || m; }).join('\n') || '—';
          reg.equipamentosCategorias = Object.assign(
            {}, reg.equipamentosCategorias || {}, categoriasNovos);
          reg.dataPrint = l[0];
          if (l[1]) reg.dataOrdem = l[1];
          if (l[3]) reg.tipo = l[3];
        }
        else guardados.push({ dataPrint: l[0], dataOrdem: l[1], ot: l[2], tipo: l[3],
          equipamentos: l[4], materiais: l[5], equipamentosCategorias: categoriasNovos,
          guardadoEm: new Date().toISOString() });
        duplicadas++; return;
      }
      guardados.push({
        dataPrint: l[0], dataOrdem: l[1], ot: l[2], tipo: l[3],
        equipamentos: l[4], materiais: l[5], equipamentosCategorias: categoriasNovos,
        guardadoEm: new Date().toISOString()
      });
      ordens.push({
        id: Date.now() + importadas,
        data: dataISO(l[1] || l[0]) + 'T00:00:00',
        numeroOT: l[2] || '-',
        tipoServico: l[3] || '-',
        categoria: '', rede: '', tipologia: '',
        adicional: '', adicionais: [], valorAdicional: 0,
        valorServicoBase: 0, pontosServico: 0, pontosAdicional: 0,
        multiplicador: '', valorMultiplicador: 0,
        equipamentos: l[4] && l[4] !== '—' ? l[4].split('\n') : [],
        equipamentosCategorias: categoriasNovos,
        materiaisUsados: materiaisObjetos(l[5]),
        tipoTrabalho: l[3] || '-',
        observacoes: '',
        valorServico: 0, pendenteValor: true, origemPrint: true
      });
      debitados += debitarAlmoxarifado(l[5], l[4]);
      importadas++;
    });
    // Reimportar é ação explícita: a OT volta a poder aparecer no
    // relatório (o tombstone fica, mas o carimbo novo sobrevive a ele).
    try {
      var importadasNorm = linhas.map(function (l) { return normOT(l[2]); }).filter(Boolean);
      var apagadosRestantes = JSON.parse(localStorage.getItem('controlePrintsApagados') || '[]')
        .filter(function (o) { return importadasNorm.indexOf(normOT(o)) < 0; });
      localStorage.setItem('controlePrintsApagados', JSON.stringify(apagadosRestantes));
    } catch (e) {}
    localStorage.setItem('controlePrints', JSON.stringify(guardados)); localStorage.setItem('controlePrintsBackup', JSON.stringify(guardados));
    localStorage.setItem('ordensTrabalho', JSON.stringify(ordens));
    localStorage.setItem('__syncLocalUpdatedAt', new Date().toISOString());
    try {
      var historico = JSON.parse(localStorage.getItem('historicoOTPorMes') || '{}');
      Object.keys(historico).forEach(function (mes) {
        historico[mes] = (historico[mes] || []).map(function (o) {
          var atual = ordens.find(function (x) { return x.id === o.id || normOT(x.numeroOT) === normOT(o.numeroOT); });
          return atual || o;
        });
      });
      localStorage.setItem('historicoOTPorMes', JSON.stringify(historico));
    } catch (e) {}
    // Atualizar a lista em memória e a tabela da tela inicial (Ordens de
    // Trabalho) sem recarregar a página. Sem isto, a OT importada fica só
    // no localStorage: não aparece na tela inicial e um salvamento
    // posterior dessa tela pode apagá-la.
    if (window.__syncCallbacks && typeof window.__syncCallbacks.onRemoteApplied === 'function') {
      try { window.__syncCallbacks.onRemoteApplied(); } catch (e) {}
    }
    if (mesImportado && typeof window.atualizarTabela === 'function') {
      try {
        var filtroMes = document.getElementById('filtroMes');
        if (filtroMes) filtroMes.value = mesImportado;
        window.atualizarTabela(mesImportado);
      } catch (e) {}
    }
    if (typeof window.notificarMudancaParaSync === 'function') { try { window.notificarMudancaParaSync('relatorio-prints'); } catch (e) {} }
    if (typeof window.salvarAgora === 'function') { try { window.salvarAgora(); } catch (e) {} }
    estado('relEstadoGuardar',
      'Importadas para Ordens de Trabalho: ' + importadas +
      (duplicadas ? '. OT já existente atualizada: ' + duplicadas : '') +
      (debitados ? '. Materiais debitados do almoxarifado: ' + debitados : '') +
      (semOT ? '. Foto sem número de OT lido, não registada: ' + semOT : '') +
      '. Confirma o valor do serviço em Ordens de Trabalho.');
    registos = []; mostrar();
  }

  function linhasDocumento() {
    var guardados = guardadosAtuais();
    var atuais = lerTabela().map(function (l) {
      return { dataPrint: l[0], dataOrdem: l[1], ot: l[2], tipo: l[3], equipamentos: l[4], materiais: l[5],
        equipamentosCategorias: (l[6] || []).reduce(function (acc, e) {
          if (e.serial) acc[e.serial] = e.categoria || '';
          return acc;
        }, {}) };
    });
    var ordens = JSON.parse(localStorage.getItem('ordensTrabalho') || '[]');
    // Unir por OT prints guardados/prévia + ordem: materiais e equipamentos
    // adicionados depois na ordem entram no PDF/Excel, sem duplicar e sem
    // descartar a linha nova por ter os mesmos equipamentos.
    return window.DocumentoOT.unirLinhasDocumento(guardados, atuais, ordens);
  }
  function baixarPdf() {
    var linhas = linhasDocumento();
    if (!linhas.length) return estado('relEstadoGuardar', 'Ainda não há OTs lidas para gerar o PDF.', true);
    if (!window.jspdf) return estado('relEstadoGuardar', 'Gerador de PDF ainda a carregar, tenta de novo.', true);
    var doc = new window.jspdf.jsPDF({ orientation: 'landscape' });
    doc.setFontSize(16);
    doc.text('Controle de OTs fechadas', 14, 16);
    doc.autoTable({
      startY: 22,
      head: [['Data do print', 'Data na ordem', 'Nº OT', 'Tipo', 'Equipamentos (serial)', 'Materiais instalados']],
      body: linhas.map(function (r) {
        return [r.dataPrint, r.dataOrdem, r.ot + (r.pagamentoIncerto ? ' ⚠️ INCERTA' : ''), r.tipo, r.equipamentos, r.materiais];
      }),
      didParseCell: function (data) {
        var r = linhas[data.row.index];
        if (r && r.pagamentoIncerto && data.section === 'body') {
          data.cell.styles.fillColor = [255, 235, 238];
          if (data.column.index === 2) {
            data.cell.styles.textColor = [183, 28, 28];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [249, 115, 22] }
    });
    var ordensResumo = linhas.map(function (r) {
      return r.ordem || { dataOrdem: r.dataOrdem, dataPrint: r.dataPrint };
    });
    var premiosPorDia = JSON.parse(localStorage.getItem('premiosFestivosPorDia') || '{}');
    var multiplicadores = JSON.parse(localStorage.getItem('multiplicadores') || '{}');
    var resumo = window.DocumentoOT.resumoDiasEspeciais(ordensResumo, premiosPorDia, multiplicadores);
    if (resumo.dias.length) {
      var moeda = localStorage.getItem('appMoeda') || '€';
      var formatar = function (valor) { return moeda + ' ' + valor.toFixed(2).replace('.', ','); };
      var y = (doc.lastAutoTable ? doc.lastAutoTable.finalY : 22) + 10;
      if (y > 165) { doc.addPage('landscape'); y = 16; }
      doc.setFontSize(13);
      doc.text('Sábados, domingos e festivos trabalhados', 14, y);
      doc.autoTable({
        startY: y + 4,
        head: [['Data', 'Tipo', 'OTs', 'Plus/incentivo']],
        body: resumo.dias.map(function (d) {
          return [d.data, d.tipo, d.ordens, formatar(d.plus)];
        }).concat([['', 'Total do plus', '', formatar(resumo.totalPlus)]]),
        styles: { fontSize: 9, cellPadding: 3 },
        headStyles: { fillColor: [79, 70, 229] }
      });
    }
    var incertas = linhas.filter(function (r) { return r.pagamentoIncerto; });
    if (incertas.length) {
      var moedaInc = localStorage.getItem('appMoeda') || '€';
      var totalInc = incertas.reduce(function (soma, r) {
        return soma + (r.ordem ? (parseFloat(r.ordem.valorServico) || 0) : 0);
      }, 0);
      var yInc = (doc.lastAutoTable ? doc.lastAutoTable.finalY : 22) + 10;
      if (yInc > 190) { doc.addPage('landscape'); yInc = 16; }
      doc.setFontSize(11);
      doc.setTextColor(183, 28, 28);
      doc.text('⚠️ Ordens com pagamento incerto: ' + incertas.length + ' OT(s) - ' +
        moedaInc + ' ' + totalInc.toFixed(2).replace('.', ',') + ' (fora dos totais)', 14, yInc);
      doc.setTextColor(33, 33, 33);
    }
    doc.save('controle-ots-fechadas.pdf');
  }

  function baixarCsv() {
    var linhas = linhasDocumento();
    if (!linhas.length) return estado('relEstadoGuardar', 'Ainda não há OTs lidas para gerar o Excel.', true);
    if (!window.XLSX) return estado('relEstadoGuardar', 'Gerador de Excel ainda a carregar, tenta de novo.', true);
    var dados = [['Data do print', 'Data na ordem', 'Nº OT', 'Tipo', 'Equipamentos (serial)', 'Materiais instalados']]
      .concat(linhas.map(function (r) { return [r.dataPrint, r.dataOrdem, r.ot + (r.pagamentoIncerto ? ' ⚠️ INCERTA' : ''), r.tipo, r.equipamentos, r.materiais]; }));
    var incertasXls = linhas.filter(function (r) { return r.pagamentoIncerto; });
    if (incertasXls.length) {
      var totalIncXls = incertasXls.reduce(function (soma, r) {
        return soma + (r.ordem ? (parseFloat(r.ordem.valorServico) || 0) : 0);
      }, 0);
      dados.push([]);
      dados.push(['⚠️ Ordens com pagamento incerto (fora dos totais)', incertasXls.length + ' OT(s)',
        (localStorage.getItem('appMoeda') || '€') + ' ' + totalIncXls.toFixed(2).replace('.', ',')]);
    }
    var ws = window.XLSX.utils.aoa_to_sheet(dados);
    ws['!cols'] = [{ wch: 14 }, { wch: 14 }, { wch: 20 }, { wch: 14 }, { wch: 34 }, { wch: 40 }];
    var wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, 'Controle OTs');
    window.XLSX.writeFile(wb, 'controle-ots-fechadas.xlsx');
  }

  document.addEventListener('submit', function (ev) {
    var btn = el('btnSalvarOuAtualizarOT');
    if (!btn || !/registrar/i.test(btn.textContent)) return;
    var numero = (el('numeroOT') || {}).value || '';
    var valor = parseFloat(String((el('valorTotal') || {}).value || '0').replace(',', '.')) || 0;
    var ordens = JSON.parse(localStorage.getItem('ordensTrabalho') || '[]');
    if (numero && otDuplicada(numero, ordens)) {
      ev.preventDefault(); ev.stopImmediatePropagation();
      alert('OT duplicada: já existe uma ordem com este número (ou igual mudando só o último dígito). Não foi registada.');
      return;
    }
    if (valor <= 0) {
      ev.preventDefault(); ev.stopImmediatePropagation();
      alert('Valor do serviço a zero. Confirma o valor antes de registar a OT.');
    }
  }, true);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', criarAba);
  else criarAba();

})();
