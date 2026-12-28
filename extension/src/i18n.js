/* Bundled, offline interface translations. User conversation text is never translated. */
(function (root) {
  'use strict';
  const LANGUAGES = Object.freeze([
    {value:'zh-CN',label:'简体中文'}, {value:'zh-TW',label:'繁體中文'},
    {value:'en',label:'English'}, {value:'ja',label:'日本語'},
    {value:'ko',label:'한국어'}, {value:'es',label:'Español'},
    {value:'fr',label:'Français'}, {value:'de',label:'Deutsch'}
  ].map(entry => Object.freeze(entry)));
  const catalogs = Object.create(null), forbidden = new Set(['__proto__','constructor','prototype']);
  for (const {value} of LANGUAGES) catalogs[value] = Object.create(null);
  function match(value) {
    if (typeof value !== 'string') return null;
    const parts = value.replace(/_/g,'-').toLowerCase().split('-'), base = parts[0];
    if (base === 'zh') {
      const script = parts.find(part => part === 'hans' || part === 'hant');
      if (script) return script === 'hant' ? 'zh-TW' : 'zh-CN';
      return parts.some(part => ['tw','hk','mo'].includes(part)) ? 'zh-TW' : 'zh-CN';
    }
    return ['en','ja','ko','es','fr','de'].includes(base) ? base : null;
  }
  function browserLanguages() {
    const nav = root.navigator;
    return nav?.languages?.length ? nav.languages : nav?.language ? [nav.language] : ['en'];
  }
  function resolve(language = 'auto', preferred = browserLanguages()) {
    if (language !== 'auto') return match(language) || 'en';
    const candidates = Array.isArray(preferred) ? preferred : [preferred];
    for (const candidate of candidates) { const locale = match(candidate); if (locale) return locale; }
    return 'en';
  }
  function register(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return;
    // Only own data properties are accepted; getters and prototype pollution are ignored.
    for (const locale of Object.keys(catalogs)) {
      const entry = Object.getOwnPropertyDescriptor(input,locale);
      const source = entry?.value;
      if (!source || typeof source !== 'object' || Array.isArray(source)) continue;
      for (const key of Object.keys(source)) {
        const descriptor = Object.getOwnPropertyDescriptor(source,key);
        if (!forbidden.has(key) && typeof descriptor?.value === 'string') catalogs[locale][key] = descriptor.value;
      }
    }
  }
  const singleCount = new Set(['{count} 条','{count} 处','预览 {count} 轮','其中 {count} 轮在当前筛选外']);
  function t(key, values = {}, language = 'auto') {
    const locale = resolve(language);
    let id = String(key);
    // Keep locale-specific singular forms in the catalogs. Never invoke getters.
    if (singleCount.has(id) && values && Object.getOwnPropertyDescriptor(values,'count')?.value === 1) {
      id = id.replace('{count}','1');
    }
    const template = catalogs[locale][id] ?? catalogs['zh-CN'][id] ?? id;
    return template.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g,(token,name) => {
      if (!values || (typeof values !== 'object' && typeof values !== 'function')) return token;
      const descriptor = Object.getOwnPropertyDescriptor(values,name);
      return descriptor && 'value' in descriptor && descriptor.value !== null && descriptor.value !== undefined ? String(descriptor.value) : token;
    });
  }
  // Columns: Simplified Chinese key, English, Traditional Chinese, Japanese,
  // Korean, Spanish, French, German. Each locale is complete for these keys.
  const rows = [
    ["没有匹配的内容","No matching content","沒有符合的內容","一致するコンテンツはありません","일치하는 콘텐츠 없음","Sin resultados","Aucun contenu correspondant","Keine passenden Inhalte"],
    ["搜索消息或序号","Search by message or number","搜尋訊息或序號","メッセージ・番号を検索","메시지 또는 번호 검색","Buscar mensaje o número","Rechercher un message ou un numéro","Nachricht oder Nummer suchen"],
    ["清除筛选","Clear filters","清除篩選","絞り込みを解除","필터 지우기","Borrar filtros","Effacer les filtres","Filter zurücksetzen"],
    ["清空选择","Clear selection","清除選取","選択を解除","선택 해제","Quitar selección","Désélectionner","Auswahl aufheben"],
    ["此窗口的收藏仅在本页有效。","Stars in this window last only for this page.","此視窗的收藏僅在本頁有效。","このウィンドウの星はこのページでのみ有効です。","이 창의 별표는 현재 페이지에서만 유지됩니다.","Los favoritos de esta ventana solo duran en esta página.","Les favoris de cette fenêtre ne valent que pour cette page.","Sterne in diesem Fenster gelten nur für diese Seite."],
    ["收藏中心","Bookmark library","收藏中心","ブックマーク管理","북마크 보관함","Favoritos","Favoris","Lesezeichen"],
    ["无法打开收藏中心，请刷新页面。","Could not open the library. Reload this page.","無法開啟收藏中心，請重新整理頁面。","ブックマークを開けません。再読み込みしてください。","보관함을 열 수 없습니다. 새로고침하세요.","No se pudo abrir la biblioteca. Recarga la página.","Impossible d’ouvrir les favoris. Actualisez la page.","Sammlung konnte nicht geöffnet werden. Seite neu laden."],
    ["取消收藏也会删除它的标题、标签、地址和摘录。继续吗？","Remove this bookmark, including its title, tags, link and excerpt?","取消收藏也會刪除標題、標籤、網址與摘錄。繼續嗎？","タイトル、タグ、リンク、抜粋も削除しますか？","북마크와 제목, 태그, 주소, 발췌문을 함께 삭제할까요?","¿Eliminar el favorito con su título, etiquetas, enlace y extracto?","Supprimer ce favori avec son titre, ses étiquettes, son adresse et son extrait ?","Lesezeichen mit Titel, Tags, Link und Auszug löschen?"],
    ["整理收藏","Organize bookmark","整理收藏","ブックマークを整理","북마크 정리","Organizar favorito","Classer ce favori","Lesezeichen bearbeiten"],
    ["取消固定","Unpin","取消固定","固定を解除","고정 해제","Desfijar","Détacher","Lösen"],
    ["与 A 对照","Compare with A","與 A 對照","A と比較","A와 비교","Comparar con A","Comparer avec A","Mit A vergleichen"],
    ["替换参考 A","Replace reference A","取代參考 A","参照 A を置換","기준 A 바꾸기","Sustituir referencia A","Remplacer la référence A","Referenz A ersetzen"],
    ["固定为参考 A","Pin as reference A","固定為參考 A","参照 A に固定","기준 A로 고정","Fijar como referencia A","Épingler comme référence A","Als Referenz A fixieren"],
    ["已固定 A，请选择另一条内容进行对照。","A pinned. Choose another item to compare.","已固定 A，請選擇另一項內容進行對照。","A を固定しました。比較対象を選択してください。","A를 고정했습니다. 비교할 항목을 선택하세요.","A fijado. Elige otro elemento para comparar.","A épinglé. Choisissez un autre élément à comparer.","A fixiert. Anderen Inhalt zum Vergleich wählen."],
    ["原文已变化","Source changed","原文已變更","原文が変わりました","원문이 변경됨","El original cambió","Original modifié","Original geändert"],
    ["内容对照","Compare content","內容對照","内容を比較","내용 비교","Comparar contenido","Comparer les contenus","Inhalte vergleichen"],
    ["并排","Side by side","並排","並べて表示","나란히","En paralelo","Côte à côte","Nebeneinander"],
    ["逐行差异","Line changes","逐行差異","行ごとの差分","줄별 차이","Cambios por línea","Différences par ligne","Zeilenvergleich"],
    ["两段内容相同","Identical text","兩段內容相同","差分はありません","두 내용이 같음","Textos idénticos","Textes identiques","Texte identisch"],
    ["内容较长，仅显示原文。","Too long for line comparison. Showing original text.","內容過長，僅顯示原文。","長いため原文のみ表示します。","내용이 길어 원문만 표시합니다.","Texto largo. Solo se muestran los originales.","Textes trop longs. Seuls les originaux sont affichés.","Für den Vergleich zu lang. Nur Originaltexte sichtbar."],
    ["交换 A / B","Swap A / B","交換 A / B","A / B を入れ替え","A / B 바꾸기","Intercambiar A / B","Inverser A / B","A / B tauschen"],
    ["新对话上下文","Context for a new chat","新對話的上下文","新しい会話の背景情報","새 대화용 맥락","Contexto para otro chat","Contexte pour une autre discussion","Kontext für neuen Chat"],
    ["只复制预览内容。请核对隐私信息，再自行粘贴。","Only the preview is copied. Check for private details before pasting.","僅複製預覽內容。請確認私人資訊後自行貼上。","プレビューのみをコピーします。個人情報を確認してから貼り付けてください。","미리보기 내용만 복사합니다. 붙여넣기 전에 개인정보를 확인하세요.","Solo se copia la vista previa. Revisa los datos privados antes de pegar.","Seul l’aperçu est copié. Vérifiez les données privées avant de coller.","Nur die Vorschau wird kopiert. Vor dem Einfügen private Angaben prüfen."],
    ["目标","Goal","目標","目標","목표","Objetivo","Objectif","Ziel"],
    ["已确认","Confirmed","已確認","確認済み","확인한 내용","Confirmado","Points confirmés","Bestätigt"],
    ["还没解决","Open questions","尚未解決","未解決の点","미해결 사항","Cuestiones pendientes","Points en suspens","Offene Fragen"],
    ["复制上下文","Copy context","複製上下文","背景情報をコピー","맥락 복사","Copiar contexto","Copier le contexte","Kontext kopieren"],
    ["回到原文","Go to passage","回到原文","原文に戻る","원문으로","Ir al texto","Voir le passage","Zum Text"],
    ["预览","Preview","預覽","プレビュー","미리보기","Vista previa","Aperçu","Vorschau"],
    ["跟随时间轴","Match timeline","跟隨時間軸","タイムラインと同じ","타임라인과 동일","Como la línea de tiempo","Comme la chronologie","Wie die Zeitleiste"],
    ["收藏可能尚未加载或不在当前分支。","Stars may be unloaded or on another branch.","收藏可能尚未載入或不在目前分支。","お気に入りが未読み込み、または別の分岐にある可能性があります。","즐겨찾기가 아직 로드되지 않았거나 다른 분기에 있습니다.","Puede haber favoritos sin cargar o en otra rama.","Des favoris peuvent être sur une autre branche ou en cours de chargement.","Favoriten sind möglicherweise noch nicht geladen oder in einem anderen Zweig."],
    ["当前对话还没有收藏。","No stars in this chat yet.","目前對話還沒有收藏。","この会話にお気に入りはまだありません。","이 대화에는 즐겨찾기가 없습니다.","Todavía no hay favoritos en este chat.","Aucun favori dans cette conversation.","Noch keine Favoriten in diesem Chat."],
    ["其中 {count} 轮在当前筛选外","{count} turns outside this filter","其中 {count} 輪在目前篩選外","うち {count} 件は絞り込み対象外","현재 필터 밖에 문답 {count}개","{count} turnos fuera del filtro","{count} échanges hors filtre","{count} Dialoge außerhalb des Filters"],
    ["含合并单元格，请核对粘贴结果。","Merged cells. Check the pasted table.","含合併儲存格，請核對貼上結果。","結合セルがあります。貼り付け結果を確認してください。","병합된 셀이 있습니다. 붙여넣기 결과를 확인하세요.","Celdas combinadas. Comprueba el resultado al pegar.","Cellules fusionnées. Vérifiez le tableau collé.","Verbundene Zellen. Eingefügte Tabelle prüfen."],
    ["来自已加载消息的链接，内容未经核实。","Links from loaded messages. Content is unverified.","來自已載入訊息的連結，內容未經查證。","読み込み済みメッセージのリンクです。内容は未確認です。","불러온 메시지에서 추출한 링크로 내용은 검증되지 않았습니다.","Enlaces de mensajes cargados. Contenido sin verificar.","Liens issus des messages chargés. Contenu non vérifié.","Links aus geladenen Nachrichten. Inhalte ungeprüft."],
    ["重要","Important","重要","重要","중요","Importante","Important","Wichtig"],
    ["可用","Useful","可用","役立つ","유용함","Útil","Utile","Nützlich"],
    ["待核实","To verify","待查證","要確認","확인 필요","Por verificar","À vérifier","Prüfen"],
    ["编辑","Edit","編輯","編集","편집","Editar","Modifier","Bearbeiten"],
    ["删除","Delete","刪除","削除","삭제","Eliminar","Supprimer","Löschen"],
    ["确认删除","Confirm deletion","確認刪除","削除を確定","삭제 확인","Confirmar eliminación","Confirmer la suppression","Löschen bestätigen"],
    ["编辑标注","Edit note","編輯標註","メモを編集","메모 편집","Editar nota","Modifier la note","Notiz bearbeiten"],
    ["保存到本机","Save on this device","儲存到本機","この端末に保存","이 기기에 저장","Guardar en este dispositivo","Enregistrer sur cet appareil","Auf diesem Gerät speichern"],
    ["保存标注","Save note","儲存標註","メモを保存","메모 저장","Guardar nota","Enregistrer la note","Notiz speichern"],
    ["写下批注（可选）","Add a note (optional)","寫下註解（選填）","メモを入力（任意）","메모 추가(선택 사항)","Añade una nota (opcional)","Ajouter une note (facultatif)","Notiz hinzufügen (optional)"],
    ["标注选中文本","Annotate selection","標註選取的文字","選択範囲にメモ","선택한 텍스트에 메모","Anotar selección","Annoter la sélection","Auswahl markieren"],
    ["标注仅在本页有效。","Note kept on this page only.","標註僅在本頁有效。","このページでのみメモを保持します。","메모는 이 페이지에서만 유지됩니다.","Nota válida solo en esta página.","Note conservée sur cette page uniquement.","Notiz gilt nur für diese Seite."],
    ["标注已保存到本机。","Note saved on this device.","標註已儲存到本機。","メモをこの端末に保存しました。","이 기기에 메모를 저장했습니다.","Nota guardada en este dispositivo.","Note enregistrée sur cet appareil.","Notiz auf diesem Gerät gespeichert."],
    ["原文尚未加载或已变化。","The passage has not loaded or has changed.","原文尚未載入或已變更。","原文が未読み込み、または変更済みです。","원문이 아직 로드되지 않았거나 변경되었습니다.","El fragmento no se ha cargado o ha cambiado.","Le passage n’est pas chargé ou a changé.","Text noch nicht geladen oder geändert."],
    ["没有稳定标识，仅本页有效。","No stable ID. Available on this page only.","沒有穩定識別碼，僅本頁有效。","固定 ID がないため、このページでのみ有効です。","고정 식별자가 없어 이 페이지에서만 유효합니다.","Sin identificador estable. Solo en esta página.","Aucun identifiant stable. Uniquement sur cette page.","Keine stabile Kennung. Nur auf dieser Seite verfügbar."],
    ["默认仅本页。勾选后保存定位信息、颜色和手写批注，不保存原文。","This page only by default. Saving keeps the position, color and your note without the original passage.","預設僅本頁。勾選後儲存位置、顏色與手寫註解，不儲存原文。","既定ではこのページのみ。オンにすると位置、色、入力したメモを保存します。原文は保存しません。","기본값은 이 페이지 전용입니다. 선택하면 위치, 색상, 작성한 메모만 저장하고 원문은 저장하지 않습니다.","Por defecto, solo esta página. Al guardar se conservan la posición, el color y tu nota, sin el texto original.","Par défaut, cette page uniquement. Seuls la position, la couleur et votre note sont enregistrés, sans l’extrait.","Standardmäßig nur auf dieser Seite. Gespeichert werden Position, Farbe und eigene Notiz, ohne Originaltext."],
    ["在一条消息中选中文字，点击“标注”添加颜色和批注。","Select text in one message and choose Notes to add a color and comment.","在一則訊息裡選取文字，點「標註」新增顏色和註解。","1 件のメッセージ内で文字を選び、「メモ」で色とコメントを追加します。","한 메시지 안에서 텍스트를 선택하고 메모를 눌러 색상과 설명을 추가하세요.","Selecciona texto de un mensaje y pulsa Notas para añadir color y un comentario.","Sélectionnez du texte dans un message, puis Notes pour ajouter une couleur et un commentaire.","Text in einer Nachricht markieren und über „Notizen“ Farbe und Kommentar hinzufügen."],
    ["划词标注已关闭，可在扩展设置中开启。","Selection notes are off. Enable them in extension settings.","劃詞標註已關閉，可在擴充功能設定中開啟。","選択範囲のメモはオフです。拡張機能の設定で有効にできます。","선택 메모가 꺼져 있습니다. 확장 프로그램 설정에서 켤 수 있습니다.","Las notas de selección están desactivadas. Actívalas en los ajustes.","Les notes sur sélection sont désactivées. Activez-les dans les paramètres.","Markierungsfunktion deaktiviert. In den Erweiterungseinstellungen aktivieren."],
    ["连同提问","Include prompt","連同提問","質問もコピー","질문 포함","Incluir pregunta","Avec la question","Mit Frage"],
    ["本机","On device","本機","端末内","기기 저장","En el dispositivo","Sur l’appareil","Auf Gerät"],
    ["仅本页","This page","僅本頁","このページのみ","이 페이지만","Esta página","Cette page","Diese Seite"],
    ["本地保存失败，请检查存储空间。","Could not save locally. Check available storage.","本機儲存失敗，請檢查儲存空間。","ローカル保存に失敗しました。空き容量を確認してください。","기기에 저장하지 못했습니다. 저장 공간을 확인하세요.","No se pudo guardar. Comprueba el espacio disponible.","Échec de l’enregistrement local. Vérifiez l’espace disponible.","Lokales Speichern fehlgeschlagen. Speicherplatz prüfen."],
    ["标注与续读","Notes and reading positions","標註與續讀","メモと読書位置","메모와 읽기 위치","Notas y posiciones","Notes et positions","Notizen und Lesepositionen"],
    ["划词标注入口","Show Notes on text selection","選字標註入口","選択時にメモを表示","선택 시 메모 표시","Mostrar Notas al seleccionar","Afficher Notes à la sélection","Notizen bei Textauswahl anzeigen"],
    ["手动记录阅读位置","Manual reading bookmarks","手動記錄閱讀位置","読書位置を手動で保存","읽기 위치 직접 기록","Guardar posición manualmente","Enregistrer la position manuellement","Leseposition manuell merken"],
    ["清空本机标注","Clear saved notes","清空本機標註","端末のメモを消去","저장한 메모 지우기","Borrar notas guardadas","Effacer les notes locales","Lokale Notizen löschen"],
    ["清空阅读位置","Clear reading positions","清空閱讀位置","読書位置を消去","읽기 위치 지우기","Borrar posiciones","Effacer les positions","Lesepositionen löschen"],
    ["清空所有手动阅读位置？收藏不受影响。","Clear all saved positions? Stars will be kept.","清空所有手動閱讀位置？收藏不受影響。","保存した読書位置をすべて消去しますか？お気に入りは残ります。","저장한 읽기 위치를 모두 지울까요? 즐겨찾기는 유지됩니다.","¿Borrar todas las posiciones? Se conservarán los favoritos.","Effacer toutes les positions ? Les favoris seront conservés.","Alle Lesepositionen löschen? Favoriten bleiben erhalten."],
    ["清空所有本机标注与批注？收藏不受影响。","Clear all saved highlights and notes? Stars will be kept.","清空所有本機標註與註解？收藏不受影響。","端末のハイライトとメモをすべて消去しますか？お気に入りは残ります。","기기에 저장한 강조 표시와 메모를 모두 지울까요? 즐겨찾기는 유지됩니다.","¿Borrar resaltados y notas locales? Se conservarán los favoritos.","Effacer tous les surlignages et notes locaux ? Les favoris seront conservés.","Lokale Markierungen und Notizen löschen? Favoriten bleiben erhalten."],
    ["已清空","Cleared","已清空","消去しました","지웠습니다","Borrado","Effacé","Gelöscht"],
    ["storage 用于设置、收藏、手动标注、续读和更新提醒。","Storage is used for settings, stars, manual notes, reading positions and update notices.","storage 用於設定、收藏、手動標註、續讀和更新提醒。","storage は設定、お気に入り、手動メモ、読書位置、更新通知に使います。","storage는 설정, 즐겨찾기, 수동 메모, 읽기 위치, 업데이트 알림에 사용됩니다.","storage guarda ajustes, favoritos, notas manuales, posiciones y avisos de actualización.","storage sert aux réglages, favoris, notes manuelles, positions et avis de mise à jour.","storage speichert Einstellungen, Favoriten, manuelle Notizen, Lesepositionen und Updatehinweise."],
    ["手动续读保留 90 天。标注默认仅本页，勾选保存才会在本机保留定位信息、颜色和批注。收藏备份不包含这些数据。","Reading positions last 90 days. Notes stay on the page unless you save their locations, colors and comments locally. Star backups exclude this data.","手動續讀保留 90 天。標註預設僅本頁，勾選儲存才會在本機保留位置、顏色和註解。收藏備份不含這些資料。","読書位置は 90 日間保持します。メモは既定ではこのページのみ。保存を選ぶと位置、色、コメントを端末に保存します。お気に入りのバックアップには含まれません。","읽기 위치는 90일 동안 유지됩니다. 메모는 기본적으로 현재 페이지 전용이며 저장을 선택하면 위치, 색상, 메모만 기기에 보관됩니다. 즐겨찾기 백업에는 포함되지 않습니다.","Las posiciones duran 90 días. Las notas son temporales salvo que guardes posición, color y comentario localmente. Se excluyen de la copia de favoritos.","Les positions durent 90 jours. Les notes restent sur la page, sauf si vous enregistrez localement position, couleur et commentaire. La sauvegarde des favoris les exclut.","Lesepositionen gelten 90 Tage. Notizen bleiben auf der Seite, bis Sie Position, Farbe und Kommentar lokal speichern. Die Favoritensicherung enthält diese Daten nicht."],
    ["搜索默认包含回复。按 Enter 或 Shift+Enter 逐处定位。“多选”可按轮次预览与导出。底部导出全部已加载消息，筛选栏只导出当前列表。","Search includes replies. Use Enter or Shift+Enter to cycle through matches. Select turns to preview and export. The footer exports all loaded messages, the filter bar just the current list.","搜尋預設包含回覆。按 Enter 或 Shift+Enter 逐處定位。「多選」可按輪次預覽與匯出。底部匯出所有已載入訊息，篩選列僅匯出目前清單。","検索には回答も含まれます。Enter または Shift+Enter で一致箇所を移動。「複数選択」でプレビューと出力ができます。下部は読み込み済みの全件、絞り込み欄は一覧のみ出力します。","검색에는 답변도 포함됩니다. Enter 또는 Shift+Enter로 일치 항목을 이동합니다. 다중 선택으로 미리 보고 내보내세요. 하단은 전체, 필터는 현재 목록을 내보냅니다.","La búsqueda incluye respuestas. Usa Enter o Shift+Enter para navegar. Elige turnos para revisarlos y exportarlos. El pie exporta todo lo cargado y el filtro solo la lista actual.","La recherche inclut les réponses. Entrée ou Maj+Entrée parcourt les résultats. Choisissez des échanges pour les prévisualiser et les exporter. Le pied exporte tout le contenu chargé, le filtre seulement la liste.","Die Suche umfasst Antworten. Enter oder Umschalt+Enter wechselt den Treffer. Dialoge zur Vorschau und zum Export auswählen. Unten werden alle geladenen Nachrichten exportiert, im Filter nur die aktuelle Liste."],
    ["复制链接","Copy link","複製連結","リンクをコピー","링크 복사","Copiar enlace","Copier le lien","Link kopieren"],
    ["手动复制","Copy manually","手動複製","手動でコピー","직접 복사","Copia manual","Copie manuelle","Manuell kopieren"],
    ["剪贴板不可用，请按 Ctrl/Cmd+C 复制。","Clipboard unavailable. Press Ctrl/Cmd+C to copy.","剪貼簿無法使用，請按 Ctrl/Cmd+C 複製。","クリップボードを使用できません。Ctrl/Cmd+C でコピーしてください。","클립보드를 사용할 수 없습니다. Ctrl/Cmd+C로 복사하세요.","Portapapeles no disponible. Pulsa Ctrl/Cmd+C para copiar.","Presse-papiers indisponible. Appuyez sur Ctrl/Cmd+C pour copier.","Zwischenablage nicht verfügbar. Mit Strg/Cmd+C kopieren."],
    ["添加","Add","新增","追加","추가","Añadir","Ajouter","Hinzufügen"],
    ["清空","Clear","清空","クリア","지우기","Vaciar","Effacer","Leeren"],
    ["第 {number} 轮","Turn {number}","第 {number} 輪","やり取り {number}","{number}번째 문답","Turno {number}","Échange {number}","Dialog {number}"],
    ["选择第 {number} 轮","Select turn {number}","選擇第 {number} 輪","やり取り {number} を選択","{number}번째 문답 선택","Elegir turno {number}","Choisir l’échange {number}","Dialog {number} auswählen"],
    ["选择这条消息","Select this message","選擇這則訊息","このメッセージを選択","이 메시지 선택","Elegir este mensaje","Choisir ce message","Nachricht auswählen"],
    ["选择本轮","Select this turn","選擇本輪","このやり取りを選択","이 문답 선택","Elegir este turno","Choisir cet échange","Diesen Dialog auswählen"],
    ["取消选择本轮","Deselect this turn","取消選擇本輪","このやり取りの選択を解除","이 문답 선택 해제","Desmarcar este turno","Désélectionner cet échange","Dialog abwählen"],
    ["选中列表","Select list","選取清單","一覧を選択","목록 선택","Elegir lista","Toute la liste","Liste wählen"],
    ["轮次，如 2,7-9","Turns, e.g. 2,7-9","輪次，如 2,7-9","例 2,7-9","예 2,7-9","Ej. 2,7-9","Ex. 2,7-9","Z. B. 2,7-9"],
    ["请输入 1 至 {max} 之间的有效轮次。","Enter valid turns from 1 to {max}.","請輸入 1 至 {max} 之間的有效輪次。","1 から {max} の範囲で指定してください。","1에서 {max} 사이의 문답 번호를 입력하세요.","Indica turnos válidos de 1 a {max}.","Indiquez des échanges entre 1 et {max}.","Gültige Dialognummern von 1 bis {max} eingeben."],
    ["{count} 轮已变化，移除后重选","Remove {count} changed turns and reselect","{count} 輪已變更，移除後重選","変更された {count} 件を外して再選択","변경된 문답 {count}개를 지운 후 다시 선택","Quitar {count} turnos modificados y volver a elegir","Retirer les {count} échanges modifiés et les resélectionner","{count} geänderte Dialoge entfernen und neu wählen"],
    ['预览 1 轮','Preview 1 turn','預覽 1 輪','1 件をプレビュー','문답 1개 미리보기','Ver 1 turno','Aperçu de 1 échange','1 Dialog ansehen'],
    ['其中 1 轮在当前筛选外','1 turn outside this filter','其中 1 輪在目前篩選外','うち 1 件は絞り込み対象外','현재 필터 밖에 문답 1개','1 turno fuera del filtro','1 échange hors filtre','1 Dialog außerhalb des Filters'],
    ['1 处','1 hit','1 處','1 か所','1곳','1 coincidencia','1 résultat','1 Treffer'],
    ['1 条','1 message','1 則','1 件','1개','1 mensaje','1 message','1 Nachricht'],
    ["预览 {count} 轮","Preview {count} turns","預覽 {count} 輪","{count} 件をプレビュー","문답 {count}개 미리보기","Ver {count} turnos","Aperçu de {count} échanges","{count} Dialoge ansehen"],
    ["导出预览","Export preview","匯出預覽","出力プレビュー","내보내기 미리보기","Vista previa","Aperçu de l’export","Exportvorschau"],
    ["全部 {count} 条","All {count}","全部 {count} 則","全 {count} 件","전체 {count}개","Total {count}","Total {count}","Alle {count}"],
    ["列表 {count} 条","List · {count}","清單 {count} 則","一覧 {count} 件","목록 {count}개","Lista · {count}","Liste · {count}","Liste · {count}"],
    ["已选回复","Selected replies","已選回覆","選択した回答","선택한 답변","Respuestas elegidas","Réponses sélectionnées","Ausgewählte Antworten"],
    ["已选问答","Selected turns","已選問答","選択した質問と回答","선택한 문답","Turnos elegidos","Échanges sélectionnés","Ausgewählte Dialoge"],
    ["部分问答不完整，请核对预览。","Some turns are incomplete. Check the preview.","部分問答不完整，請核對預覽。","一部のやり取りが不完全です。プレビューを確認してください。","일부 문답이 불완전합니다. 미리보기를 확인하세요.","Hay turnos incompletos. Revisa la vista previa.","Certains échanges sont incomplets. Vérifiez l’aperçu.","Einige Dialoge sind unvollständig. Bitte Vorschau prüfen."],
    ["这轮问答不完整，仅包含已读取的消息。","Incomplete turn. Only loaded messages are included.","這輪問答不完整，只包含已讀取的訊息。","質問と回答の一部のみ読み込まれています。","이 문답은 불완전합니다. 불러온 메시지만 포함됩니다.","Turno incompleto. Solo se incluyen los mensajes cargados.","Échange incomplet. Seuls les messages chargés sont inclus.","Unvollständiger Dialog. Nur geladene Nachrichten enthalten."],
    ["历史加载中，早期消息可能缺失。","Loading history. Earlier messages may be missing.","歷史載入中，早期訊息可能缺少。","履歴の読み込み中です。古いメッセージが欠けている場合があります。","기록을 불러오는 중입니다. 이전 메시지가 누락될 수 있습니다.","Cargando historial. Pueden faltar mensajes anteriores.","Chargement de l’historique. Des messages antérieurs peuvent manquer.","Verlauf wird geladen. Ältere Nachrichten können fehlen."],
    ["部分历史尚未读取。","Some history has not loaded yet.","部分歷史尚未讀取。","履歴の一部が未読み込みです。","일부 기록을 아직 불러오지 못했습니다.","Parte del historial aún no se ha cargado.","Une partie de l’historique reste à charger.","Der Verlauf ist nur teilweise geladen."],
    ["有消息可能尚未完成。","Some messages may be unfinished.","有訊息可能尚未完成。","未完了のメッセージがある可能性があります。","아직 작성 중인 메시지가 있을 수 있습니다.","Puede haber mensajes sin terminar.","Certains messages peuvent être incomplets.","Einige Nachrichten sind möglicherweise noch unvollständig."],
    ["前进到下一处","Go forward","前進到下一處","次の位置に進む","앞으로 이동","Avanzar","Avancer","Vorwärts"],
    ["读到这里","Save reading position","讀到這裡","ここまで読んだ","여기까지 읽음","Guardar posición","Marquer ma position","Leseposition merken"],
    ["继续阅读","Resume reading","繼續閱讀","続きを読む","이어서 읽기","Seguir leyendo","Reprendre la lecture","Weiterlesen"],
    ["已继续上次阅读。","Resumed at your saved position.","已從上次位置繼續閱讀。","前回の位置に戻りました。","저장한 위치에서 이어서 읽습니다.","Se ha recuperado la posición guardada.","Lecture reprise à la position enregistrée.","An der gespeicherten Stelle fortgesetzt."],
    ["已记住阅读位置，90 天内可继续。","Position saved for 90 days.","已記住閱讀位置，90 天內可繼續。","読書位置を 90 日間保存します。","읽던 위치가 90일 동안 저장됩니다.","Posición guardada durante 90 días.","Position enregistrée pour 90 jours.","Leseposition für 90 Tage gespeichert."],
    ["阅读位置仅在本页有效。","Reading position saved for this page only.","閱讀位置僅在本頁有效。","読書位置はこのページでのみ有効です。","읽던 위치는 이 페이지에서만 유효합니다.","Posición válida solo en esta página.","Position valable sur cette page uniquement.","Leseposition gilt nur für diese Seite."],
    ["阅读位置尚未加载或已变化。","The saved position is not loaded or has changed.","閱讀位置尚未載入或已變更。","保存位置は未読み込み、または変更済みです。","저장 위치를 아직 불러오지 못했거나 위치가 변경되었습니다.","La posición guardada aún no se ha cargado o ha cambiado.","La position n’est pas encore chargée ou a changé.","Gespeicherte Position noch nicht geladen oder geändert."],
    ["手动记住当前位置，刷新后仍按原设置打开。","Save your place manually. Reload behavior stays the same.","手動記住目前位置，重新整理後仍按原設定開啟。","手動で位置を記録します。再読み込み時の動作は変わりません。","현재 위치를 직접 저장합니다. 새로고침 동작은 그대로입니다.","Guarda tu posición a mano. La recarga sigue igual.","Enregistrez votre position manuellement. Le rechargement reste inchangé.","Position manuell speichern. Das Verhalten beim Neuladen bleibt gleich."],
    ["消息","Messages","訊息","メッセージ","메시지","Mensajes","Messages","Beiträge"],
    ["内容","Contents","內容","コンテンツ","콘텐츠","Contenido","Contenu","Inhalte"],
    ["标注","Notes","標註","メモ","메모","Notas","Notes","Notizen"],
    ["多选","Select","多選","複数選択","다중 선택","Elegir","Choisir","Auswahl"],
    ["完成","Done","完成","完了","완료","Listo","Terminé","Fertig"],
    ["代码","Code","程式碼","コード","코드","Código","Code","Code"],
    ["表格","Tables","表格","表","표","Tablas","Tableaux","Tabellen"],
    ["来源","Sources","來源","出典","출처","Fuentes","Sources","Quellen"],
    ["公式","Math","公式","数式","수식","Fórmulas","Formules","Formeln"],
    ["仅回复","Replies only","僅回覆","回答のみ","답변만","Solo respuestas","Réponses seules","Nur Antworten"],
    ["仅复制回复","Copy reply only","僅複製回覆","回答のみコピー","답변만 복사","Copiar solo la respuesta","Copier la réponse seule","Nur Antwort kopieren"],
    ["仅含已加载内容","Loaded content only","僅含已載入的內容","読み込み済みの内容のみ","불러온 내용만","Solo contenido cargado","Contenu chargé uniquement","Nur geladene Inhalte"],
    ["仅当前分支","Current branch only","僅目前分支","現在の分岐のみ","현재 분기만","Solo la rama actual","Branche actuelle uniquement","Nur aktueller Zweig"],
    ["仅筛选当前结果，不改变时间轴","Filter these results without changing the timeline","只篩選目前結果，不變更時間軸","タイムラインを変えずに結果を絞り込む","타임라인을 바꾸지 않고 현재 결과만 필터링","Filtrar sin cambiar la línea de tiempo","Filtrer les résultats sans modifier la chronologie","Ergebnisse filtern, ohne die Zeitleiste zu ändern"],
    ["另有 {count} 条","Show {count} hidden","另有 {count} 則","非表示の {count} 件を表示","숨겨진 {count}개 표시","Mostrar {count} ocultos","Afficher les {count} masqués","{count} weitere anzeigen"],
    ["{count} 处","{count} hits","{count} 處","{count} か所","{count}곳","{count} coincidencias","{count} résultats","{count} Treffer"],
    ["第 {current} / {total} 处","Match {current} of {total}","第 {current} / {total} 處","一致 {current} / {total}","{current} / {total}번째 일치","Coincidencia {current} de {total}","Résultat {current} sur {total}","Treffer {current} von {total}"],
    ["上一处","Previous match","上一處","前の一致","이전 일치","Coincidencia anterior","Résultat précédent","Vorheriger Treffer"],
    ["下一处","Next match","下一處","次の一致","다음 일치","Coincidencia siguiente","Résultat suivant","Nächster Treffer"],
    ["原文位置已变化，已定位到消息。","The text moved. Jumped to the message.","原文位置已變更，已定位到訊息。","原文の位置が変わったため、メッセージに移動しました。","원문 위치가 바뀌어 메시지로 이동했습니다.","El texto cambió de lugar. Se ha abierto el mensaje.","Le texte a bougé. Accès au message.","Textposition geändert. Zur Nachricht gesprungen."],
    ["内容已变化，请重新选择。","Content changed. Please select again.","內容已變更，請重新選擇。","内容が変わりました。選び直してください。","내용이 변경되었습니다. 다시 선택하세요.","El contenido cambió. Vuelve a elegir.","Le contenu a changé. Refaites votre sélection.","Inhalt geändert. Bitte erneut auswählen."],
    ["搜索内容或语言…","Search content or language…","搜尋內容或語言…","内容や言語を検索…","내용 또는 언어 검색…","Buscar contenido o idioma…","Rechercher un contenu ou un langage…","Inhalt oder Sprache suchen…"],
    ["当前范围没有这类内容。","No items of this type in the current selection.","目前範圍沒有這類內容。","この範囲に該当する内容はありません。","현재 범위에 해당 항목이 없습니다.","No hay contenido de este tipo en este intervalo.","Aucun contenu de ce type dans la sélection.","Keine Inhalte dieses Typs im aktuellen Bereich."],
    ["返回目录","Back to index","返回目錄","目次に戻る","목록으로 돌아가기","Volver al índice","Retour à l’index","Zurück zum Verzeichnis"],
    ["更多操作","More actions","更多操作","その他の操作","더보기","Más acciones","Autres actions","Weitere Aktionen"],
    ["回到提问","Go to prompt","回到提問","質問へ戻る","질문으로 이동","Ir a la pregunta","Revenir à la question","Zur Frage"],
    ["复制","Copy","複製","コピー","복사","Copiar","Copier","Kopieren"],
    ["已复制","Copied","已複製","コピーしました","복사됨","Copiado","Copié","Kopiert"],
    ["复制 Markdown","Copy Markdown","複製 Markdown","Markdown をコピー","Markdown 복사","Copiar Markdown","Copier en Markdown","Markdown kopieren"],
    ["复制 TSV","Copy TSV","複製 TSV","TSV をコピー","TSV 복사","Copiar TSV","Copier en TSV","TSV kopieren"],
    ["复制摘录","Copy excerpt","複製摘錄","抜粋をコピー","발췌문 복사","Copiar fragmento","Copier l’extrait","Auszug kopieren"],
    ["复制本轮问答","Copy prompt and reply","複製本輪問答","この質問と回答をコピー","질문과 답변 복사","Copiar pregunta y respuesta","Copier la question et la réponse","Frage und Antwort kopieren"],
    ["复制这条消息","Copy this message","複製這則訊息","このメッセージをコピー","이 메시지 복사","Copiar este mensaje","Copier ce message","Nachricht kopieren"],
    ['有新版本可用，建议更新以获得更好的使用体验。','A new version is available. Update for a better experience.','有新版本可用，建議更新以獲得更好的使用體驗。','新しいバージョンがあります。より快適に使うために更新をおすすめします。','새 버전을 사용할 수 있습니다. 더 나은 사용 환경을 위해 업데이트해 주세요.','Hay una nueva versión. Actualiza para mejorar tu experiencia.','Une nouvelle version est disponible. Mettez à jour pour profiter des améliorations.','Eine neue Version ist verfügbar. Wir empfehlen ein Update für eine bessere Nutzung.'],
    ['查看更新方法','How to update','查看更新方法','更新方法を見る','업데이트 방법','Cómo actualizar','Comment mettre à jour','So geht das Update'],
    ['收起更新方法','Hide instructions','收合更新方法','更新方法を閉じる','업데이트 방법 접기','Ocultar instrucciones','Masquer les instructions','Anleitung ausblenden'],
    ['稍后提醒','Remind me later','稍後提醒','後で通知','나중에 알림','Recordar más tarde','Me le rappeler plus tard','Später erinnern'],
    ['24 小时后再提醒此版本','Remind me about this version in 24 hours','24 小時後再提醒此版本','このバージョンについて24時間後に再通知','24시간 후 이 버전 다시 알림','Volver a avisarme de esta versión en 24 horas','Me rappeler cette version dans 24 heures','In 24 Stunden erneut an diese Version erinnern'],
    ['先保存工作并关闭扩展设置和 PDF 预览，重启浏览器后刷新对话页。','Save your work and close the extension settings and PDF previews. Restart the browser and refresh your chat tabs.','先儲存工作並關閉擴充功能設定和 PDF 預覽，重新啟動瀏覽器後重新整理對話頁。','作業内容を保存し、拡張機能の設定と PDF プレビューを閉じてください。ブラウザを再起動し、会話ページを再読み込みします。','작업을 저장하고 확장 프로그램 설정과 PDF 미리보기를 닫으세요. 브라우저를 다시 시작한 후 대화 페이지를 새로고침하세요.','Guarda tu trabajo y cierra los ajustes de la extensión y las vistas previas de PDF. Reinicia el navegador y recarga las pestañas de chat.','Enregistrez votre travail et fermez les paramètres de l’extension et les aperçus PDF. Redémarrez le navigateur et actualisez les onglets de discussion.','Speichern Sie Ihre Arbeit und schließen Sie die Erweiterungseinstellungen und PDF-Vorschauen. Starten Sie den Browser neu und laden Sie die Chats neu.'],
    ['手动检查时，在地址栏打开 {page}，开启开发者模式并点击“更新”。','To check manually, enter {page} in the address bar, turn on Developer mode and select Update.','若要手動檢查，請在網址列開啟 {page}，啟用開發人員模式並點選「更新」。','手動で確認するには、アドレスバーで {page} を開き、デベロッパーモードを有効にして「更新」を選びます。','직접 확인하려면 주소창에 {page} 주소를 입력하고 개발자 모드를 켠 다음 업데이트를 선택하세요.','Para comprobarlo manualmente, abre {page} en la barra de direcciones, activa el modo de desarrollador y selecciona Actualizar.','Pour vérifier manuellement, ouvrez {page} dans la barre d’adresse, activez le mode développeur et cliquez sur Mettre à jour.','Für eine manuelle Prüfung öffnen Sie {page} in der Adressleiste, aktivieren den Entwicklermodus und wählen „Aktualisieren“.'],
    ['未能保存提醒时间，请重试。','Could not save the reminder. Please try again.','無法儲存提醒時間，請重試。','通知設定を保存できませんでした。もう一度お試しください。','알림 시간을 저장하지 못했습니다. 다시 시도해 주세요.','No se ha podido guardar el recordatorio. Vuelve a intentarlo.','Impossible d’enregistrer le rappel. Réessayez.','Die Erinnerung konnte nicht gespeichert werden. Bitte erneut versuchen.'],
    ['打开消息目录 · Alt+Shift+T','Open outline · Alt+Shift+T','開啟訊息目錄 · Alt+Shift+T','目次を開く · Alt+Shift+T','목차 열기 · Alt+Shift+T','Abrir índice · Alt+Shift+T','Ouvrir le sommaire · Alt+Shift+T','Übersicht öffnen · Alt+Shift+T'],
    ['收起消息目录 · Alt+Shift+T','Close outline · Alt+Shift+T','收合訊息目錄 · Alt+Shift+T','目次を閉じる · Alt+Shift+T','목차 닫기 · Alt+Shift+T','Cerrar índice · Alt+Shift+T','Fermer le sommaire · Alt+Shift+T','Übersicht schließen · Alt+Shift+T'],
    ['目录','Index','目錄','目次','목차','Índice','Plan','Index'],
    ['{site} 对话时间轴','{site} conversation timeline','{site} 對話時間軸','{site} の会話タイムライン','{site} 대화 타임라인','Cronología de {site}','Chronologie {site}','{site}-Gesprächsverlauf'],
    ['消息目录','Message outline','訊息目錄','メッセージ目次','메시지 목차','Índice de mensajes','Sommaire des messages','Nachrichtenübersicht'],
    ['对话导航','Chat navigator','對話導覽','会話ナビ','대화 탐색','Navegación','Navigation','Chatübersicht'],
    ['把长对话，变成清晰的路径。','Find your way through long conversations.','讓長對話，變成清楚的路徑。','長い会話を、わかりやすく。','긴 대화를 쉽게 탐색하세요.','Encuentra tu camino en conversaciones largas.','Retrouvez votre chemin dans les longues conversations.','Lange Gespräche übersichtlich erkunden.'],
    ['收起目录 · Esc','Close outline · Esc','收合目錄 · Esc','目次を閉じる · Esc','목차 닫기 · Esc','Cerrar índice · Esc','Fermer le sommaire · Esc','Übersicht schließen · Esc'],
    ['搜索已加载消息或序号…','Search loaded messages or numbers…','搜尋已載入訊息或序號…','読み込み済みのメッセージや番号を検索…','불러온 메시지 또는 번호 검색…','Buscar mensajes cargados o números…','Rechercher les messages chargés ou un numéro…','Geladene Nachrichten oder Nummern suchen…'],
    ['搜索本页已加载过的消息','Search messages loaded on this page','搜尋本頁已載入過的訊息','このページで読み込んだメッセージを検索','이 페이지에서 불러온 메시지 검색','Buscar mensajes cargados en esta página','Rechercher les messages chargés sur cette page','Auf dieser Seite geladene Nachrichten durchsuchen'],
    ['清空搜索','Clear search','清除搜尋','検索をクリア','검색 지우기','Borrar búsqueda','Effacer la recherche','Suche löschen'],
    ['显示消息范围','Message scope','顯示訊息範圍','表示するメッセージ','메시지 표시 범위','Mensajes visibles','Messages affichés','Nachrichtenbereich'],
    ['只看我的提问','My prompts','只看我的提問','自分の質問のみ','내 질문만','Mis preguntas','Mes questions','Meine Fragen'],
    ['提问与回复','All messages','提問與回覆','質問と回答','질문 및 답변','Todo el chat','Tout le chat','Alle Beiträge'],
    ['仅看收藏','Show bookmarks only','只看收藏','ブックマークのみ表示','북마크만 표시','Solo marcadores','Afficher les favoris','Nur Lesezeichen anzeigen'],
    ['收藏','Bookmarks','收藏','保存','북마크','Guardados','Favoris','Lesezeichen'],
    ['{count} 条','{count} messages','{count} 則','{count} 件','{count}개','{count} mensajes','{count} messages','{count} Nachrichten'],
    ['当前消息','Current messages','目前訊息','現在のメッセージ','현재 메시지','Mensajes actuales','Messages actuels','Aktuelle Nachrichten'],
    ['密集节点精确选择','Choose crowded markers precisely','密集節點精確選取','密集したマーカーを選択','밀집된 노드 정밀 선택','Elegir marcadores agrupados','Choisir les repères rapprochés','Dichte Markierungen gezielt auswählen'],
    ['前一组附近消息','Previous nearby messages','上一組附近訊息','近くのメッセージ：前へ','이전 주변 메시지','Grupo cercano anterior','Messages voisins précédents','Vorherige benachbarte Nachrichten'],
    ['后一组附近消息','Next nearby messages','下一組附近訊息','近くのメッセージ：次へ','다음 주변 메시지','Grupo cercano siguiente','Messages voisins suivants','Nächste benachbarte Nachrichten'],
    ['退出附近消息，恢复当前显示范围','Leave nearby messages and restore the current scope','退出附近訊息，恢復目前顯示範圍','周辺表示を終了して元の範囲に戻る','주변 메시지 표시를 종료하고 이전 범위 복원','Salir de cercanos y restaurar el alcance','Quitter les voisins et rétablir la portée','Nachbarschaft verlassen und Bereich wiederherstellen'],
    ['退出附近','Show all','退出附近','周辺表示を終了','주변 표시 종료','Ver todos','Tout afficher','Alle anzeigen'],
    ['返回刚才的阅读位置','Return to your previous reading position','返回剛才的閱讀位置','前の閲覧位置に戻る','이전 읽기 위치로 돌아가기','Volver a la posición de lectura anterior','Revenir à la position de lecture précédente','Zur vorherigen Lesestelle zurückkehren'],
    ['返回阅读处','Back to reading','返回閱讀處','閲覧位置に戻る','읽던 곳으로','Volver a leer','Revenir à la lecture','Zur Lesestelle'],
    ['当前已加载内容','Currently loaded content','目前已載入內容','読み込み済みの内容','현재 불러온 내용','Contenido cargado','Contenu chargé','Geladene Inhalte'],
    ['跳到第一条消息','Go to first message','跳至第一則訊息','最初のメッセージへ','첫 메시지로','Ir al primer mensaje','Aller au premier message','Zur ersten Nachricht'],
    ['首条','First','首則','最初','처음','Primero','Premier','Anfang'],
    ['跳到最后一条消息','Go to last message','跳至最後一則訊息','最後のメッセージへ','마지막 메시지로','Ir al último mensaje','Aller au dernier message','Zur letzten Nachricht'],
    ['末条','Last','末則','最後','마지막','Último','Dernier','Ende'],
    ['识别状态与快捷键','Detection status and shortcuts','辨識狀態與快捷鍵','認識状態とショートカット','인식 상태 및 단축키','Detección y atajos','Détection et raccourcis','Erkennung und Tastenkürzel'],
    ['重新识别当前页面','Rescan current page','重新辨識目前頁面','現在のページを再検出','현재 페이지 다시 인식','Volver a detectar esta página','Analyser à nouveau cette page','Aktuelle Seite neu erkennen'],
    ['重新识别','Rescan','重新辨識','再検出','다시 인식','Detectar','Analyser','Neu erkennen'],
    ['导出对话','Export chat','匯出對話','会話を出力','대화 내보내기','Exportar chat','Exporter le dialogue','Chat exportieren'],
    ['导出格式','Export format','匯出格式','出力形式','내보내기 형식','Formato','Format','Dateiformat'],
    ['导出当前列表的 {count} 条已加载消息为 {format}','Export these {count} loaded messages as {format}','將目前清單的 {count} 則訊息匯出為 {format}','一覧の {count} 件を {format} で出力','현재 목록의 메시지 {count}개를 {format} 형식으로 내보내기','Exportar estos {count} mensajes a {format}','Exporter ces {count} messages en {format}','Diese {count} Nachrichten als {format} exportieren'],
    ['保存为 PDF','Save as PDF','儲存為 PDF','PDF として保存','PDF로 저장','Guardar como PDF','Enregistrer en PDF','Als PDF speichern'],
    ['正在准备 PDF…','Preparing PDF…','正在準備 PDF…','PDF を準備中…','PDF 준비 중…','Preparando PDF…','Préparation du PDF…','PDF wird vorbereitet…'],
    ['从原网址加载图片（{count}）','Load images from source ({count})','從原網址載入圖片（{count}）','元の URL から画像を読み込む（{count} 件）','원본 주소에서 이미지 불러오기 ({count}개)','Cargar imágenes desde el origen ({count})','Charger les images depuis leur source ({count})','Bilder von der Quelle laden ({count})'],
    ['有 {count} 张原图未能载入，已保留链接。','Kept links for {count} images that could not be loaded.','有 {count} 張原圖未能載入，已保留連結。','読み込めなかった画像 {count} 件はリンクで表示します。','불러오지 못한 이미지 {count}개의 링크를 유지했습니다.','Se conservaron los enlaces de {count} imágenes que no se cargaron.','Les liens de {count} images indisponibles ont été conservés.','Für {count} nicht geladene Bilder bleiben die Links erhalten.'],
    ['在打印窗口中选择“另存为 PDF”。','Choose “Save as PDF” in the print dialog.','在列印視窗中選擇「另存為 PDF」。','印刷画面で「PDF に保存」を選択してください。','인쇄 창에서 ‘PDF로 저장’을 선택하세요.','Selecciona «Guardar como PDF» en el cuadro de impresión.','Choisissez « Enregistrer au format PDF » dans la fenêtre d’impression.','Im Druckdialog „Als PDF speichern“ wählen.'],
    ['无法读取导出内容，请回到对话重新导出。','Return to the conversation and export again to load the preview.','請回到對話重新匯出，以載入預覽。','会話に戻り、もう一度出力してください。','대화로 돌아가 다시 내보내세요.','Vuelve a la conversación y expórtala de nuevo.','Revenez à la conversation et relancez l’export.','Zum Chat zurückkehren und erneut exportieren.'],
    ['搜索索引有长度限制，导出保留已读取的完整正文。','Search text is length-limited. Export keeps the full content read from each message.','搜尋索引有長度限制，匯出保留已讀取的完整正文。','検索用の文字数に上限があります。出力には取得した本文全体が含まれます。','검색에는 길이 제한이 있으며 내보낼 때는 읽은 본문 전체를 포함합니다.','La búsqueda limita la longitud. La exportación conserva todo el contenido leído.','La recherche limite la longueur. L’export conserve tout le contenu lu.','Der Suchindex hat ein Zeichenlimit. Der Export enthält den gesamten eingelesenen Inhalt.'],
    ['导出对话中的提问与回复（{count} 条已加载消息）','Export prompts and replies ({count} loaded messages)','匯出對話中的提問與回覆（{count} 則已載入訊息）','質問と回答を出力（読込済み {count} 件）','질문과 답변 내보내기 (로드된 메시지 {count}개)','Exportar preguntas y respuestas ({count} mensajes cargados)','Exporter les questions et les réponses ({count} messages chargés)','Fragen und Antworten exportieren ({count} geladene Nachrichten)'],
    ['导出当前列表为 Markdown','Export current list as Markdown','將目前清單匯出為 Markdown','現在の一覧を Markdown で出力','현재 목록을 Markdown으로 내보내기','Exportar lista actual a Markdown','Exporter la liste en Markdown','Aktuelle Liste als Markdown exportieren'],
    ['导出','Export','匯出','出力','내보내기','Exportar','Exporter','Exportieren'],
    ['仅已加载消息 · 点击节点才自动翻页定位','Loaded messages only · Select a marker to locate older messages','僅已載入訊息 · 點選節點才自動翻頁定位','読み込み済みのみ · マーカー選択時にページを移動','불러온 메시지만 · 노드 선택 시 이전 메시지 탐색','Solo mensajes cargados · Selecciona un marcador para localizar','Messages chargés uniquement · Sélectionnez un repère pour naviguer','Nur geladene Nachrichten · Markierung zur Suche auswählen'],
    ['随页面加载自动更新','Updates as the page loads','隨頁面載入自動更新','ページの読み込みに合わせて更新','페이지 로딩에 맞춰 업데이트','Se actualiza al cargar la página','Mise à jour au chargement de la page','Aktualisiert sich beim Laden der Seite'],
    ['取消定位','Cancel navigation','取消定位','移動をキャンセル','이동 취소','Cancelar navegación','Annuler la navigation','Navigation abbrechen'],
    ['取消','Cancel','取消','キャンセル','취소','Cancelar','Annuler','Abbrechen'],
    ['重试网页定位','Retry locating the message','重試網頁定位','メッセージへの移動を再試行','메시지 위치 찾기 다시 시도','Reintentar localizar el mensaje','Réessayer de localiser le message','Nachricht erneut suchen'],
    ['重试','Retry','重試','再試行','다시 시도','Reintentar','Réessayer','Erneut versuchen'],
    ['初始化','Initializing','初始化','初期化中','초기화 중','Iniciando','Initialisation','Initialisierung'],
    ['关闭','Close','關閉','閉じる','닫기','Cerrar','Fermer','Schließen'],
    ['关闭提示','Dismiss notice','關閉提示','通知を閉じる','알림 닫기','Cerrar aviso','Fermer la notification','Hinweis schließen'],
    ['网页暂未恢复目标消息，请重试。','The page has not restored this message. Please retry.','網頁尚未還原目標訊息，請重試。','ページで対象のメッセージを復元できませんでした。再試行してください。','페이지에서 메시지를 복원하지 못했습니다. 다시 시도하세요.','La página aún no ha restaurado el mensaje. Reinténtalo.','La page n’a pas restauré ce message. Réessayez.','Die Seite hat die Nachricht noch nicht wiederhergestellt. Bitte erneut versuchen.'],
    ['正在定位{name}…{paging}','Locating {name}…{paging}','正在定位{name}…{paging}','{name}へ移動中…{paging}','{name} 찾는 중…{paging}','Localizando {name}…{paging}','Localisation de {name}…{paging}','{name} wird gesucht…{paging}'],
    [' 自动换页中',' Loading pages',' 正在自動翻頁',' ページを読み込み中',' 페이지 로딩 중',' Cargando páginas',' Chargement des pages',' Seiten werden geladen'],
    ['已加载过 {count} 条 · 网页当前挂载 {mounted} 条','{count} observed · {mounted} currently on page','已載入過 {count} 則 · 網頁目前掛載 {mounted} 則','読込済み {count} 件 · ページ内 {mounted} 件','불러온 메시지 {count}개 · 현재 페이지 {mounted}개','{count} cargados · {mounted} presentes en la página','{count} chargés · {mounted} présents sur la page','{count} erfasst · {mounted} aktuell auf der Seite'],
    ['已索引 {count} 条 · 网页当前挂载 {mounted} 条','{count} indexed · {mounted} currently on page','已索引 {count} 則 · 網頁目前掛載 {mounted} 則','索引済み {count} 件 · ページ内 {mounted} 件','색인 {count}개 · 현재 페이지 {mounted}개','{count} indexados · {mounted} presentes en la página','{count} indexés · {mounted} présents sur la page','{count} indexiert · {mounted} aktuell auf der Seite'],
    ['已索引当前分支 · 点击节点定位','Current branch indexed · Select a marker to jump','已索引目前分支 · 點選節點定位','現在の分岐を索引済み · マーカーを選んで移動','현재 분기 색인 완료 · 노드를 선택해 이동','Rama actual indexada · Selecciona un marcador para ir','Branche actuelle indexée · Sélectionnez un repère pour naviguer','Aktueller Zweig indexiert · Markierung zum Springen auswählen'],
    ['正在后台加载当前对话历史…','Loading chat history in the background…','正在背景載入目前對話記錄…','会話履歴をバックグラウンドで読み込み中…','백그라운드에서 대화 기록을 불러오는 중…','Cargando el historial en segundo plano…','Chargement de l’historique en arrière-plan…','Chatverlauf wird im Hintergrund geladen…'],
    ['已索引部分历史 · 点击节点定位','Partial history · Select a marker to jump','已索引部分記錄 · 點選節點定位','履歴の一部を索引済み · マーカーで移動','일부 기록 색인 완료 · 노드를 선택해 이동','Historial parcial · Selecciona un marcador para ir','Historique partiel · Sélectionnez un repère pour naviguer','Verlauf teilweise erfasst · Markierung zum Springen auswählen'],
    ['已加载 {count} 条消息 · 仅当前对话','{count} loaded messages · Current chat only','已載入 {count} 則訊息 · 僅目前對話','{count} 件読み込み済み · 現在の会話のみ','메시지 {count}개 불러옴 · 현재 대화만','{count} mensajes cargados · Solo este chat','{count} messages chargés · Conversation actuelle','{count} Nachrichten geladen · Nur dieser Chat'],
    ['不自动补全历史 · 点击旧节点，自动换页定位','No background history loading · Select older markers to locate','不自動補齊歷史 · 點選舊節點才翻頁定位','履歴は自動取得しません · 過去のマーカーを選んで移動','기록 자동 로딩 안 함 · 이전 노드를 선택해 이동','Sin carga de historial en segundo plano · Selecciona para localizar','Pas de chargement automatique de l’historique · Cliquez pour naviguer','Kein automatisches Nachladen · Alte Markierungen zur Suche auswählen'],
    ['设置保存失败；扩展更新后请刷新此页面。','Could not save settings. Refresh this page after updating the extension.','設定儲存失敗；擴充功能更新後請重新整理此頁。','設定を保存できません。拡張機能の更新後はページを再読み込みしてください。','설정을 저장하지 못했습니다. 확장 프로그램 업데이트 후 페이지를 새로고침하세요.','No se guardó la configuración. Recarga la página tras actualizar la extensión.','Impossible d’enregistrer les réglages. Actualisez la page après la mise à jour.','Einstellungen konnten nicht gespeichert werden. Seite nach dem Update neu laden.'],
    ['提问 {number}','Prompt {number}','提問 {number}','質問 {number}','질문 {number}','Pregunta {number}','Question {number}','Frage {number}'],
    ['回复 {number}','Reply {number}','回覆 {number}','回答 {number}','답변 {number}','Respuesta {number}','Réponse {number}','Antwort {number}'],
    ['提问','Prompt','提問','質問','질문','Pregunta','Question','Frage'],
    ['回复','Reply','回覆','回答','답변','Respuesta','Réponse','Antwort'],
    ['已取消临时收藏','Temporary bookmark removed','已取消暫存收藏','一時ブックマークを削除しました','임시 북마크를 해제했습니다','Marcador temporal eliminado','Favori temporaire supprimé','Temporäres Lesezeichen entfernt'],
    ['当前会话没有稳定编号，收藏仅在本页有效。','This chat has no stable ID. Bookmarks last only while this page is open.','目前對話沒有穩定編號，收藏僅於本頁有效。','会話に固定 ID がありません。ブックマークはこのページでのみ有効です。','고정 대화 ID가 없어 북마크는 이 페이지에서만 유지됩니다.','Este chat no tiene ID estable. Los marcadores solo duran en esta página.','Cette conversation n’a pas d’identifiant stable. Les favoris sont temporaires.','Dieser Chat hat keine feste ID. Lesezeichen gelten nur auf dieser Seite.'],
    ['已取消收藏','Bookmark removed','已取消收藏','ブックマークを削除しました','북마크를 해제했습니다','Marcador eliminado','Favori supprimé','Lesezeichen entfernt'],
    ['已收藏，保存在此浏览器','Bookmarked in this browser','已收藏，儲存於此瀏覽器','このブラウザーに保存しました','이 브라우저에 북마크를 저장했습니다','Marcador guardado en este navegador','Favori enregistré dans ce navigateur','Lesezeichen in diesem Browser gespeichert'],
    ['收藏保存失败：请刷新页面，或检查扩展存储是否已满。','Could not save bookmark. Refresh the page or check extension storage.','收藏儲存失敗：請重新整理頁面，或檢查擴充功能儲存空間。','保存できませんでした。ページを再読み込みするか、拡張機能の保存領域を確認してください。','북마크를 저장하지 못했습니다. 새로고침하거나 저장 공간을 확인하세요.','No se guardó el marcador. Recarga la página o revisa el almacenamiento.','Impossible d’enregistrer le favori. Actualisez la page ou vérifiez le stockage.','Lesezeichen nicht gespeichert. Seite neu laden oder Erweiterungsspeicher prüfen.'],
    ['页面识别失败：{error}','Page detection failed: {error}','頁面辨識失敗：{error}','ページの認識に失敗しました：{error}','페이지 인식 실패: {error}','Error de detección: {error}','Échec de détection : {error}','Seitenerkennung fehlgeschlagen: {error}'],
    ['识别器：{adapter}','Adapter: {adapter}','辨識器：{adapter}','アダプター：{adapter}','어댑터: {adapter}','Adaptador: {adapter}','Adaptateur : {adapter}','Adapter: {adapter}'],
    ['{users} 条提问 / {assistants} 条回复','{users} prompts / {assistants} replies','{users} 則提問 / {assistants} 則回覆','質問 {users} 件 / 回答 {assistants} 件','질문 {users}개 / 답변 {assistants}개','{users} preguntas / {assistants} respuestas','{users} questions / {assistants} réponses','{users} Fragen / {assistants} Antworten'],
    ['页面挂载：{count} 条','On page: {count} messages','頁面掛載：{count} 則','ページ内：{count} 件','페이지에 표시됨: {count}개','En la página: {count} mensajes','Sur la page : {count} messages','Auf der Seite: {count} Nachrichten'],
    ['收藏：此浏览器本地保存','Bookmarks: saved locally in this browser','收藏：儲存於此瀏覽器本機','ブックマーク：このブラウザー内に保存','북마크: 이 브라우저에 로컬 저장','Marcadores: guardados en este navegador','Favoris : stockés dans ce navigateur','Lesezeichen: lokal in diesem Browser'],
    ['收藏：临时会话，仅本页有效','Bookmarks: temporary, current page only','收藏：暫存對話，僅本頁有效','ブックマーク：一時保存、このページのみ','북마크: 임시 대화, 현재 페이지만','Marcadores: temporales, solo esta página','Favoris : temporaires, sur cette page uniquement','Lesezeichen: temporär, nur diese Seite'],
    ['Alt+Shift+T：展开/收起目录','Alt+Shift+T: open/close outline','Alt+Shift+T：展開／收合目錄','Alt+Shift+T：目次を開く／閉じる','Alt+Shift+T: 목차 열기/닫기','Alt+Shift+T: abrir/cerrar índice','Alt+Shift+T : ouvrir/fermer le sommaire','Alt+Shift+T: Übersicht öffnen/schließen'],
    ['Alt+Shift+↑ / ↓：上一条/下一条','Alt+Shift+↑ / ↓: previous/next message','Alt+Shift+↑ / ↓：上一則／下一則','Alt+Shift+↑ / ↓：前／次のメッセージ','Alt+Shift+↑ / ↓: 이전/다음 메시지','Alt+Shift+↑ / ↓: mensaje anterior/siguiente','Alt+Shift+↑ / ↓ : message précédent/suivant','Alt+Shift+↑ / ↓: vorherige/nächste Nachricht'],
    ['更多设置：浏览器工具栏的扩展图标','More settings: extension icon in the browser toolbar','更多設定：瀏覽器工具列的擴充功能圖示','その他の設定：ブラウザーの拡張機能アイコン','추가 설정: 브라우저 도구 모음의 확장 아이콘','Más opciones: icono de la extensión en el navegador','Autres réglages : icône de l’extension dans le navigateur','Weitere Einstellungen: Erweiterungssymbol im Browser'],
    ['附近 {start}–{end} / {total}','Nearby {start}–{end} / {total}','附近 {start}–{end} / {total}','周辺 {start}–{end} / {total}','주변 {start}–{end} / {total}','Cercanos {start}–{end} / {total}','Voisins {start}–{end} / {total}','Benachbart {start}–{end} / {total}'],
    ['{users} 条提问 · {assistants} 条回复','{users} prompts · {assistants} replies','{users} 則提問 · {assistants} 則回覆','質問 {users} 件 · 回答 {assistants} 件','질문 {users}개 · 답변 {assistants}개','{users} preguntas · {assistants} respuestas','{users} questions · {assistants} réponses','{users} Fragen · {assistants} Antworten'],
    ['导出当前列表的 {count} 条已加载消息为 Markdown','Export these {count} loaded messages as Markdown','將目前清單的 {count} 則已載入訊息匯出為 Markdown','一覧の {count} 件を Markdown で出力','현재 목록의 메시지 {count}개를 Markdown으로 내보내기','Exportar estos {count} mensajes cargados a Markdown','Exporter ces {count} messages chargés en Markdown','Diese {count} geladenen Nachrichten als Markdown exportieren'],
    ['展开或收起{name}的章节目录','Expand or collapse sections in {name}','展開或收合{name}的章節目錄','{name}の見出しを展開／折りたたむ','{name}의 목차 펼치기/접기','Expandir o contraer secciones de {name}','Développer ou réduire les sections de {name}','Abschnitte von {name} ein-/ausklappen'],
    ['查看章节 · {count}','Sections · {count}','查看章節 · {count}','見出し · {count}','목차 · {count}','Secciones · {count}','Sections · {count}','Abschnitte · {count}'],
    ['收起章节 · {count}','Hide sections · {count}','收合章節 · {count}','見出しを閉じる · {count}','목차 접기 · {count}','Ocultar secciones · {count}','Masquer les sections · {count}','Abschnitte schließen · {count}'],
    ['{name}的章节','Sections in {name}','{name}的章節','{name}の見出し','{name}의 목차','Secciones de {name}','Sections de {name}','Abschnitte von {name}'],
    ['取消收藏','Remove bookmark','取消收藏','ブックマークを解除','북마크 해제','Quitar marcador','Retirer des favoris','Lesezeichen entfernen'],
    ['收藏这条消息','Bookmark this message','收藏這則訊息','このメッセージを保存','이 메시지 북마크','Guardar este mensaje','Ajouter ce message aux favoris','Diese Nachricht als Lesezeichen speichern'],
    ['没有符合条件的消息','No matching messages','沒有符合條件的訊息','一致するメッセージがありません','일치하는 메시지가 없습니다','No hay mensajes coincidentes','Aucun message correspondant','Keine passenden Nachrichten'],
    ['还没有识别到消息','No messages detected yet','尚未辨識到訊息','メッセージはまだ検出されていません','아직 메시지를 찾지 못했습니다','Aún no se detectan mensajes','Aucun message détecté pour le moment','Noch keine Nachrichten erkannt'],
    ['试试更短的关键词、切换范围，或关闭收藏筛选。','Try a shorter search, change the scope, or turn off the bookmark filter.','試試較短的關鍵字、切換範圍，或關閉收藏篩選。','短いキーワード、表示範囲の変更、ブックマーク絞り込みの解除をお試しください。','검색어를 줄이거나 범위를 바꾸고 북마크 필터를 해제해 보세요.','Prueba una búsqueda más corta, cambia el alcance o quita el filtro de marcadores.','Essayez des mots plus courts, changez la portée ou désactivez le filtre des favoris.','Kürzeren Suchbegriff, anderen Bereich oder ohne Lesezeichenfilter versuchen.'],
    ['请打开一段对话。内容已显示但这里仍为空时，可重新识别，或在扩展设置中查看诊断、配置备用选择器。','Open a conversation. If messages are visible but this list is empty, rescan or check diagnostics and fallback selectors in settings.','請開啟一段對話。若訊息已顯示但清單仍空白，請重新辨識，或在設定中查看診斷與備用選擇器。','会話を開いてください。表示済みのメッセージが見つからない場合は、再検出するか設定で診断と予備セレクターを確認してください。','대화를 여세요. 메시지가 보이는데 목록이 비어 있으면 다시 인식하거나 설정에서 진단과 대체 선택자를 확인하세요.','Abre una conversación. Si ves mensajes pero la lista está vacía, vuelve a detectar o revisa los diagnósticos y selectores alternativos en ajustes.','Ouvrez une conversation. Si des messages sont visibles mais la liste est vide, relancez l’analyse ou vérifiez les diagnostics et sélecteurs dans les réglages.','Gespräch öffnen. Sind Nachrichten sichtbar, aber die Liste leer, neu erkennen oder Diagnose und Ersatzselektoren in den Einstellungen prüfen.'],
    ['第 {current} / {total} 条 · 已加载','{current} / {total} · Loaded','第 {current} / {total} 則 · 已載入','{current} / {total} 件 · 読込済み','{current} / {total} · 불러옴','{current} / {total} · Cargados','{current} / {total} · Chargés','{current} / {total} · Geladen'],
    ['会话正在切换，请稍后重新选择。','The conversation is changing. Please select again shortly.','對話正在切換，請稍後重新選取。','会話を切り替え中です。少し待って再度選択してください。','대화 전환 중입니다. 잠시 후 다시 선택하세요.','La conversación está cambiando. Vuelve a seleccionar en un momento.','La conversation change. Réessayez dans un instant.','Das Gespräch wird gewechselt. Bitte gleich erneut auswählen.'],
    ['已返回刚才的阅读位置','Returned to your reading position','已返回剛才的閱讀位置','前の閲覧位置に戻りました','이전 읽기 위치로 돌아왔습니다','Has vuelto a la posición de lectura anterior','Retour à la position de lecture précédente','Zur vorherigen Lesestelle zurückgekehrt'],
    ['已定位章节：{title}','Section found: {title}','已定位章節：{title}','見出しに移動しました：{title}','목차로 이동: {title}','Sección localizada: {title}','Section trouvée : {title}','Abschnitt gefunden: {title}'],
    ['章节已变化，已定位到所在回复。','The section changed. Moved to its reply instead.','章節已變更，已定位至所在回覆。','見出しが変わったため、該当する回答に移動しました。','목차가 변경되어 해당 답변으로 이동했습니다.','La sección ha cambiado. Se ha abierto la respuesta.','La section a changé. La réponse correspondante est affichée.','Der Abschnitt wurde geändert. Zugehörige Antwort geöffnet.'],
    ['已定位到{name}','Moved to {name}','已定位至{name}','{name}に移動しました','{name}(으)로 이동했습니다','Se ha abierto {name}','Navigation vers {name}','Zu {name} gewechselt'],
    ['本条正文缓存已截断。','The cached body of this message was truncated.','本則正文快取已截斷。','このメッセージのキャッシュ本文は省略されています。','이 메시지의 캐시 본문이 잘렸습니다.','La caché de este mensaje está truncada.','Le texte mis en cache de ce message est tronqué.','Der zwischengespeicherte Nachrichtentext wurde gekürzt.'],
    ['附近消息','Nearby messages','附近訊息','周辺のメッセージ','주변 메시지','Mensajes cercanos','Messages voisins','Benachbarte Nachrichten'],
    ['收藏列表','Bookmark list','收藏清單','ブックマーク一覧','북마크 목록','Lista de marcadores','Liste des favoris','Lesezeichenliste'],
    ['搜索结果','Search results','搜尋結果','検索結果','검색 결과','Resultados de búsqueda','Résultats de recherche','Suchergebnisse'],
    ['当前显示列表','Current list','目前顯示清單','現在の一覧','현재 표시 목록','Lista actual','Liste actuelle','Aktuelle Liste'],
    ['{count} 条消息使用已加载的纯文本缓存，部分格式不可用。','{count} messages use cached plain text; some formatting is unavailable.','{count} 則訊息使用已載入的純文字快取，部分格式無法使用。','{count} 件はキャッシュのプレーンテキストを使用しています。一部の書式は利用できません。','메시지 {count}개는 일반 텍스트 캐시를 사용하여 일부 서식이 없습니다.','{count} mensajes usan texto en caché; parte del formato no está disponible.','{count} messages utilisent le texte brut en cache ; certaines mises en forme sont indisponibles.','{count} Nachrichten verwenden Klartext aus dem Cache; einige Formatierungen fehlen.'],
    ['对话导出','Conversation export','對話匯出','会話のエクスポート','대화 내보내기','Exportación de conversación','Export de conversation','Gesprächsexport'],
    ['范围：{scope}，{count} 条已加载消息。未加载内容不包含。','Scope: {scope}, {count} loaded messages. Unloaded content is not included.','範圍：{scope}，{count} 則已載入訊息。不包含未載入內容。','範囲：{scope}、読み込み済み {count} 件。未読込の内容は含まれません。','범위: {scope}, 불러온 메시지 {count}개. 불러오지 않은 내용은 제외됩니다.','Alcance: {scope}, {count} mensajes cargados. No incluye contenido sin cargar.','Portée : {scope}, {count} messages chargés. Le contenu non chargé est exclu.','Bereich: {scope}, {count} geladene Nachrichten. Nicht geladene Inhalte sind ausgeschlossen.'],
    ['已导出 {count} 条已加载消息','Exported {count} loaded messages','已匯出 {count} 則已載入訊息','読み込み済み {count} 件を出力しました','불러온 메시지 {count}개를 내보냈습니다','Se exportaron {count} mensajes cargados','{count} messages chargés exportés','{count} geladene Nachrichten exportiert'],
    ['导出失败，请稍后重试。','Export failed. Please try again.','匯出失敗，請稍後重試。','出力に失敗しました。再試行してください。','내보내지 못했습니다. 다시 시도하세요.','Error al exportar. Inténtalo de nuevo.','Échec de l’export. Réessayez.','Export fehlgeschlagen. Bitte erneut versuchen.'],
    ['已识别 {count} 条已加载消息','Detected {count} loaded messages','已辨識 {count} 則已載入訊息','読み込み済み {count} 件を検出しました','불러온 메시지 {count}개를 인식했습니다','Se detectaron {count} mensajes cargados','{count} messages chargés détectés','{count} geladene Nachrichten erkannt'],
    ['仅本次页面实际加载过的消息；刷新或切换会话后重新建立','Only messages loaded on this page; rebuilt after refresh or chat changes','僅本次頁面實際載入過的訊息；重新整理或切換對話後重建','このページで読み込んだメッセージのみ。再読込や会話切替で再構築します','현재 페이지에서 불러온 메시지만 포함하며 새로고침이나 대화 전환 시 다시 구성합니다','Solo mensajes cargados en esta página; se reconstruye al recargar o cambiar de chat','Messages chargés sur cette page uniquement ; recréés après actualisation ou changement de conversation','Nur auf dieser Seite geladene Nachrichten; nach Neuladen oder Chatwechsel neu aufgebaut'],
    ['点击已加载节点时按需自动翻页定位；失败提示重试，不弹缓存正文','Selecting observed markers loads pages as needed; failures offer retry, not a cached-text viewer','點選已載入節點時才按需翻頁定位；失敗可重試，不顯示快取正文視窗','読み込み済みのマーカーを選択した時のみページを移動。失敗時は再試行を表示し、キャッシュ表示で代用しません','불러온 노드 선택 시에만 필요한 페이지를 로딩합니다. 실패 시 다시 시도하며 캐시 뷰어로 대체하지 않습니다','Seleccionar marcadores carga páginas según sea necesario; en caso de fallo permite reintentar sin mostrar una copia en caché','La sélection charge les pages nécessaires ; un échec propose de réessayer, sans lecteur de texte en cache','Markierungen laden bei Bedarf Seiten nach; bei Fehlern erneut versuchen, ohne Cache-Textfenster'],
    ['每条正文最多120000字符；超出总缓存预算时仅保留摘要与节点','Up to 120,000 characters per message; summaries and markers remain after the cache limit','每則正文最多 120,000 字元；超過快取預算後僅保留摘要與節點','本文は 1 件 120,000 文字まで。キャッシュ上限を超えると要約とマーカーのみ保持します','메시지당 최대 120,000자이며 캐시 한도를 넘으면 요약과 노드만 유지합니다','Hasta 120.000 caracteres por mensaje; al alcanzar el límite se conservan resúmenes y marcadores','Jusqu’à 120 000 caractères par message ; au-delà du cache, seuls résumés et repères sont conservés','Bis zu 120.000 Zeichen je Nachricht; nach Erreichen des Cache-Limits bleiben Zusammenfassungen und Markierungen'],
    ['无法读取扩展设置。扩展更新后，请刷新页面。','Could not read extension settings. Refresh the page after updating.','無法讀取擴充功能設定。更新後請重新整理頁面。','拡張機能の設定を読み込めません。更新後はページを再読み込みしてください。','확장 설정을 읽지 못했습니다. 업데이트 후 페이지를 새로고침하세요.','No se pudo leer la configuración. Recarga la página tras actualizar.','Impossible de lire les réglages. Actualisez la page après la mise à jour.','Erweiterungseinstellungen nicht lesbar. Seite nach dem Update neu laden.'],
    ['当前页面','Current page','目前頁面','現在のページ','현재 페이지','Página actual','Page actuelle','Aktuelle Seite'],
    ['CSS 选择器语法无效','Invalid CSS selector syntax','CSS 選擇器語法無效','CSS セレクターの構文が無効です','CSS 선택자 문법이 올바르지 않습니다','Sintaxis de selector CSS no válida','Syntaxe de sélecteur CSS invalide','Ungültige CSS-Selektorsyntax'],
    ['图片','Image','圖片','画像','이미지','Imagen','Image','Bild'],
    ['[图片]','[Image]','[圖片]','[画像]','[이미지]','[Imagen]','[Image]','[Bild]'],
    ['[图片、音频或其他非文本消息]','[Image, audio, or other non-text message]','[圖片、音訊或其他非文字訊息]','[画像・音声などのテキスト以外のメッセージ]','[이미지, 오디오 또는 기타 비텍스트 메시지]','[Imagen, audio u otro mensaje no textual]','[Image, audio ou autre message non textuel]','[Bild, Audio oder andere nicht textbasierte Nachricht]'],
    ['[非文本消息或内容尚未呈现]','[Non-text message or content not yet rendered]','[非文字訊息或內容尚未顯示]','[テキスト以外のメッセージ、または未表示の内容]','[비텍스트 메시지 또는 아직 표시되지 않은 내용]','[Mensaje no textual o contenido aún no visible]','[Message non textuel ou contenu pas encore affiché]','[Nicht textbasierte Nachricht oder noch nicht angezeigter Inhalt]'],
    ['[索引已截断]','[Index truncated]','[索引已截斷]','[インデックスは省略されています]','[색인이 잘렸습니다]','[Índice truncado]','[Index tronqué]','[Index gekürzt]'],
    ['未识别','Not detected','未辨識','未検出','인식되지 않음','No detectado','Non détecté','Nicht erkannt'],
    ['不是有效的 对话时间轴助手 收藏备份。','This is not a valid Conversation Timeline bookmark backup.','這不是有效的對話時間軸助手收藏備份。','有効な会話タイムラインのブックマークバックアップではありません。','올바른 대화 타임라인 북마크 백업이 아닙니다.','No es una copia válida de los marcadores de Cronología de conversaciones.','Ce n’est pas une sauvegarde valide des favoris de Conversation Timeline.','Keine gültige Lesezeichen-Sicherung von Conversation Timeline.'],
    ['备份条目超过 20,000 条限制。','The backup exceeds the 20,000-entry limit.','備份項目超過 20,000 則限制。','バックアップは上限の 20,000 件を超えています。','백업이 최대 20,000개 항목을 초과했습니다.','La copia supera el límite de 20.000 entradas.','La sauvegarde dépasse la limite de 20 000 entrées.','Die Sicherung überschreitet das Limit von 20.000 Einträgen.'],
    ['备份中存在无效的收藏记录，未导入。','The backup contains invalid bookmarks and was not imported.','備份含有無效的收藏記錄，未匯入。','無効なブックマークが含まれているため、インポートしませんでした。','백업에 잘못된 북마크가 있어 가져오지 않았습니다.','La copia contiene marcadores no válidos y no se ha importado.','La sauvegarde contient des favoris invalides et n’a pas été importée.','Die Sicherung enthält ungültige Lesezeichen und wurde nicht importiert.'],
    ['跟随浏览器','Browser language','跟隨瀏覽器','ブラウザーに合わせる','브라우저 언어','Idioma del navegador','Langue du navigateur','Browsersprache'],
    ['界面语言','Interface language','介面語言','表示言語','인터페이스 언어','Idioma de la interfaz','Langue de l’interface','Oberflächensprache']
  ];
  const columns = ['en','zh-TW','ja','ko','es','fr','de'];
  for (const row of rows) {
    catalogs['zh-CN'][row[0]] = row[0];
    columns.forEach((locale,index) => { catalogs[locale][row[0]] = row[index + 1]; });
  }
  const api = Object.freeze({LANGUAGES,resolve,t,register});
  root.GTNextI18n = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
