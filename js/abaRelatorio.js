// Aba Relatório: enviar prints das OTs fechadas, subir para o Drive do
// técnico, ler os dados e montar o relatório de controle dentro do app.
(function () {
  'use strict';

  var driveToken = null;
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
      '<p>Envia os prints da OT fechada e dos materiais. Eles sobem para a pasta ' +
      '<strong>OTs - prints</strong> no teu Google Drive, o app lê os dados e monta o relatório. ' +
      'No fim do mês podes apagar os prints da pasta para renovar.</p>' +
      '<p><button id="relBtnDrive" type="button" class="btn-secondary">🔐 Ligar Google Drive</button></p>' +
      '<p id="relEstadoDrive">Drive ainda não ligado.</p>' +
      '<h3>1. Escolher prints</h3>' +
      '<p>Seleciona os prints na ordem: OT, materiais, OT, materiais…</p>' +
      '<input id="relFicheiros" type="file" accept="image/*" multiple>' +
      '<p><button id="relBtnProcessar" type="button">Enviar e ler prints</button></p>' +
      '<p id="relEstado"></p>' +
      '<h3>2. Conferir e guardar</h3>' +
      '<p>Confere os dados lidos. Podes tocar numa célula para corrigir antes de guardar.</p>' +
      '<div class="table-responsive"><table><thead><tr>' +
      '<th>Data do print</th><th>Data na ordem</th><th>Nº OT</th><th>Tipo</th>' +
      '<th>Equipamentos (serial)</th><th>Materiais instalados</th>' +
      '</tr></thead><tbody id="relLinhas">' +
      '<tr><td colspan="6">Ainda sem prints lidos.</td></tr>' +
      '</tbody></table></div>' +
      '<p><button id="relBtnGuardar" type="button">Guardar no relatório</button> ' +
      '<button id="relBtnCsv" type="button" class="btn-secondary">Baixar documento (CSV)</button></p>' +
      '<p id="relEstadoGuardar"></p>' +
      '<h3>3. Fim do mês</h3>' +
      '<p>Apaga os prints da pasta OTs - prints no Drive. O relatório guardado fica.</p>' +
      '<p><button id="relBtnApagar" type="button" class="btn-secondary">Apagar prints do Drive</button></p>' +
      '<p id="relEstadoApagar"></p>' +
      '</section>';

    var primeira = document.querySelector('.tab-content');
    if (primeira && primeira.parentNode) primeira.parentNode.appendChild(aba);
    else document.body.appendChild(aba);

    el('relBtnDrive').addEventListener('click', ligarDrive);
    el('relBtnProcessar').addEventListener('click', processar);
    el('relBtnGuardar').addEventListener('click', guardar);
    el('relBtnCsv').addEventListener('click', baixarCsv);
    el('relBtnApagar').addEventListener('click', apagarPrints);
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
    opcoes.headers = Object.assign({ Authorization: 'Bearer ' + driveToken }, opcoes.headers || {});
    return fetch(url, opcoes).then(function (r) {
      if (!r.ok) throw new Error('Drive respondeu ' + r.status);
      return r;
    });
  }

  function garantirPasta() {
    if (pastaId) return Promise.resolve(pastaId);
    var q = encodeURIComponent("name='OTs - prints' and mimeType='application/vnd.google-apps.folder' and trashed=false");
    return driveFetch('https://www.googleapis.com/drive/v3/files?q=' + q + '&fields=files(id,name)')
      .then(function (r) { return r.json(); })
      .then(function (lista) {
        if (lista.files && lista.files.length) { pastaId = lista.files[0].id; return pastaId; }
        return driveFetch('https://www.googleapis.com/drive/v3/files', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'OTs - prints', mimeType: 'application/vnd.google-apps.folder' })
        }).then(function (r) { return r.json(); })
          .then(function (criada) { pastaId = criada.id; return pastaId; });
      });
  }

  function ligarDrive() {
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
          return garantirPasta();
        });
    }).then(function () {
      estado('relEstadoDrive', 'Drive ligado. Pasta OTs - prints pronta.');
    }).catch(function (e) {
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
    if (!driveToken) return estado('relEstadoApagar', 'Liga primeiro o Google Drive.', true);
    if (!confirm('Apagar todos os prints da pasta OTs - prints?')) return;
    garantirPasta().then(function (id) {
      var q = encodeURIComponent("'" + id + "' in parents and trashed=false");
      return driveFetch('https://www.googleapis.com/drive/v3/files?q=' + q + '&fields=files(id,name)&pageSize=1000')
        .then(function (r) { return r.json(); });
    }).then(function (lista) {
      var ficheiros = lista.files || [];
      return ficheiros.reduce(function (p, f) {
        return p.then(function () {
          return driveFetch('https://www.googleapis.com/drive/v3/files/' + f.id, { method: 'DELETE' });
        });
      }, Promise.resolve()).then(function () { return ficheiros.length; });
    }).then(function (n) {
      estado('relEstadoApagar', 'Prints apagados: ' + n + '. Pasta renovada.');
    }).catch(function (e) {
      estado('relEstadoApagar', 'Erro ao apagar: ' + e.message, true);
    });
  }

  // ---------- Leitura dos prints (regras do controle) ----------
  var TITULOS = [
    [/ORANGE\s+VISITAS/i, 'Avaria'], [/ORANGE\s+ACTUACIONES/i, 'Instalação'],
    [/M[ÁA]SM[ÓO]VIL\s+[ÓO]RDENES/i, 'Instalação'], [/M[ÁA]SM[ÓO]VIL\s+AVER[ÍI]A/i, 'Avaria'],
    [/TELECABLE\s+[ÓO]RDENES/i, 'Instalação'], [/TELECABLE\s+AVER[ÍI]A/i, 'Avaria']
  ];

  function categoriaEquipamento(nome) {
    var n = nome.toLowerCase();
    if (/mando|control remoto/.test(n)) return null; // mando vai para materiais
    if (/extensi[óo]n wifi|repetidor|mesh/.test(n)) return 'Mesh';
    if (/tarjeta|sim\s*4g|mm\s*b2c/.test(n)) return 'Chip';
    if (/\bstb\b|deco|4k|android|kaon/.test(n)) return 'Deco';
    if (/router|\bont\b|\bonu\b|arcadyan|livebox|neba/.test(n)) return 'Router';
    return null;
  }

  function extrairOT(texto) {
    var tipo = '';
    for (var i = 0; i < TITULOS.length; i++) {
      if (TITULOS[i][0].test(texto)) { tipo = TITULOS[i][1]; break; }
    }
    var ot = (texto.match(/\b(?:WD_\d+|MFTTH\d+|FTTH\d+|\d{6,}\.-\d+)\b/) || [''])[0];
    var cita = texto.match(/cita[^0-9]{0,40}(\d{2})[\/-](\d{2})[\/-](\d{4})/i);
    var qualquer = texto.match(/(\d{2})[\/-](\d{2})[\/-](\d{4})/);
    var m = cita || qualquer;
    return { ot: ot, tipo: tipo, dataOrdem: m ? m[1] + '/' + m[2] + '/' + m[3] : '' };
  }

  function extrairMateriais(texto) {
    var equipamentos = [], materiais = [];
    var linhas = texto.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    for (var i = 0; i < linhas.length; i++) {
      var linha = linhas[i];
      if (/^aviso/i.test(linha)) break; // equipamento autorizado não conta
      var qtd = (linha.match(/\((\d+)\)\s*$/) || [])[1] || '1';
      var cat = categoriaEquipamento(linha);
      var serial = ((linhas[i + 1] || '').match(/\b[A-Z]{2,}[A-Z0-9]{6,}\b/) || [])[0] || '';
      if (cat && serial) { equipamentos.push(cat + ' — ' + serial + ' (' + qtd + ')'); i++; }
      else if (/^\d{5,}\b/.test(linha) || /mando|control remoto/i.test(linha)) materiais.push(linha);
    }
    return { equipamentos: equipamentos, materiais: materiais };
  }

  function dataPrint(ficheiro) {
    var d = new Date(ficheiro.lastModified || Date.now());
    function p(n) { return String(n).padStart(2, '0'); }
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
  }

  function processar() {
    var ficheiros = Array.prototype.slice.call(el('relFicheiros').files)
      .sort(function (a, b) { return a.name.localeCompare(b.name); });
    if (!ficheiros.length) return estado('relEstado', 'Escolhe primeiro os prints.', true);
    if (!window.Tesseract) return estado('relEstado', 'Leitor de prints ainda a carregar, tenta de novo.', true);
    registos = [];
    var cadeia = Promise.resolve();
    ficheiros.forEach(function (ficheiro, i) {
      cadeia = cadeia.then(function () {
        estado('relEstado', 'A processar print ' + (i + 1) + ' de ' + ficheiros.length + '…');
        var subir = driveToken ? subirParaDrive(ficheiro) : Promise.resolve();
        return subir.then(function () {
          return window.Tesseract.recognize(ficheiro, 'spa');
        }).then(function (res) {
          var texto = (res.data && res.data.text) || '';
          if (!/materiales de la actuaci/i.test(texto)) {
            var dados = extrairOT(texto);
            registos.push({
              dataPrint: dataPrint(ficheiro), dataOrdem: dados.dataOrdem,
              ot: dados.ot, tipo: dados.tipo, equipamentos: [], materiais: []
            });
          } else if (registos.length) {
            var mat = extrairMateriais(texto);
            var ultimo = registos[registos.length - 1];
            ultimo.equipamentos.push.apply(ultimo.equipamentos, mat.equipamentos);
            ultimo.materiais.push.apply(ultimo.materiais, mat.materiais);
          }
        });
      });
    });
    cadeia.then(function () {
      mostrar();
      estado('relEstado', driveToken
        ? 'Prints enviados para o Drive e lidos. Confere abaixo.'
        : 'Prints lidos (Drive não ligado, não subiram). Confere abaixo.');
    }).catch(function (e) { estado('relEstado', 'Erro: ' + e.message, true); });
  }

  function mostrar() {
    el('relLinhas').innerHTML = registos.map(function (r) {
      return '<tr>' + [r.dataPrint, r.dataOrdem, r.ot, r.tipo,
        r.equipamentos.join('\n') || '—', r.materiais.join('\n') || '—']
        .map(function (v) {
          return '<td contenteditable="true" style="white-space:pre-line">' +
            v.replace(/</g, '&lt;') + '</td>';
        }).join('') + '</tr>';
    }).join('') || '<tr><td colspan="6">Ainda sem prints lidos.</td></tr>';
  }

  function lerTabela() {
    return Array.prototype.slice.call(el('relLinhas').querySelectorAll('tr'))
      .map(function (tr) {
        return Array.prototype.slice.call(tr.querySelectorAll('td'))
          .map(function (td) { return td.innerText.trim(); });
      }).filter(function (l) { return l.length === 6; });
  }

  function guardar() {
    var linhas = lerTabela();
    if (!linhas.length) return estado('relEstadoGuardar', 'Nada para guardar ainda.', true);
    var guardados = JSON.parse(localStorage.getItem('controlePrints') || '[]');
    linhas.forEach(function (l) {
      guardados.push({
        dataPrint: l[0], dataOrdem: l[1], ot: l[2], tipo: l[3],
        equipamentos: l[4], materiais: l[5], guardadoEm: new Date().toISOString()
      });
    });
    localStorage.setItem('controlePrints', JSON.stringify(guardados));
    estado('relEstadoGuardar', 'Guardado no relatório: ' + linhas.length + ' OT(s). Total: ' + guardados.length + '.');
  }

  function baixarCsv() {
    var guardados = JSON.parse(localStorage.getItem('controlePrints') || '[]');
    var cab = 'Data do print;Data na ordem;Nº OT;Tipo;Equipamentos (serial);Materiais instalados';
    var corpo = guardados.map(function (r) {
      return [r.dataPrint, r.dataOrdem, r.ot, r.tipo, r.equipamentos, r.materiais]
        .map(function (v) { return '"' + String(v || '').replace(/"/g, '""') + '"'; }).join(';');
    });
    var blob = new Blob(['\ufeff' + [cab].concat(corpo).join('\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'relatorio-ots.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', criarAba);
  else criarAba();
})();
