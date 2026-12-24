/* 人生百年時代 YouTube企画ボード
   - Firebase設定がある場合：Googleログイン＋Firestoreでチーム共有
   - 設定が無い場合：デモモード（この端末のlocalStorageに保存） */
(function(){
"use strict";

var TYPES = ["テーマ解説（長尺）","セミナー切り抜き","Shorts"];
var PILLARS = ["働き方の整理","コミュニケーション術","副業の見極め","その他"];
var STATUSES = ["候補","企画中","台本","制作","公開済み","見送り"];
var LS_KEY = "jyp_demo_ideas_v1";

var state = {
  mode: "demo",           // "demo" | "live"
  user: null,             // {email,name,photo}
  role: null,             // "admin" | "member" | null
  ideas: [],
  view: "board",
  quickFilter: "all",
  currentId: null,
  unsub: null
};

function $(id){ return document.getElementById(id); }
function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
function toast(msg){ var t=$("toast"); t.textContent=msg; t.classList.add("show"); setTimeout(function(){ t.classList.remove("show"); },2600); }
function setSave(txt){ $("saveState").textContent = txt||""; }
function todayStr(){ var d=new Date(); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); }
function nowIso(){ return new Date().toISOString(); }
function newId(){ return "idea-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2,8); }
function meEmail(){ return state.mode==="demo" ? "" : (state.user? state.user.email : ""); }
function meName(){ return state.mode==="demo" ? "（デモ）" : (state.user? (state.user.name||state.user.email) : ""); }
function creatorLabel(x){ return x.createdByName || x.createdBy || "不明"; }
function updaterLabel(x){ return x.updatedByName || x.updatedBy || ""; }

function approvalLabel(a){
  if(!a || !a.state || a.state==="none") return "未申請";
  if(a.state==="requested") return "確認待ち";
  if(a.state==="approved") return "承認済み";
  if(a.state==="rejected") return "差し戻し";
  return "未申請";
}
function approvalClass(a){
  if(!a) return "";
  if(a.state==="requested") return "requested";
  if(a.state==="approved") return "approved";
  if(a.state==="rejected") return "rejected";
  return "";
}

/* ---------- デモ用データ ---------- */
function seedIdeas(){
  return [
    { id:newId(), title:"「仕事を辞めたい」と思ったときに、まずやる3つの整理", type:"テーマ解説（長尺）", pillar:"働き方の整理",
      audience:"今の仕事を続けていいか迷う20〜30代", summary:"辞める／続けるの二択で悩む前に、疲れ・人間関係・仕事内容のどれが重いかを分けて考える回。第1回セミナー（2027-01-04）の前日に公開して、セミナーへの入口にする。",
      status:"候補", assignee:"", due:"2027-01-03", links:"", seminarMemo:"",
      planApproval:{state:"none"}, publishApproval:{state:"none"}, approvalHistory:"",
      videoUrl:"", publishedAt:"", viewsMemo:"", createdBy:"（サンプル）", createdAt:nowIso(), updatedAt:nowIso(), version:1 },
    { id:newId(), title:"副業詐欺の見分け方：始める前に確かめる3つのサイン", type:"テーマ解説（長尺）", pillar:"副業の見極め",
      audience:"副業を始めたいが不安な人", summary:"「簡単作業で高収入」などの誘い文句と、契約前に確かめるポイントを一般的な注意喚起として整理する回。",
      status:"候補", assignee:"", due:"", links:"", seminarMemo:"",
      planApproval:{state:"none"}, publishApproval:{state:"none"}, approvalHistory:"",
      videoUrl:"", publishedAt:"", viewsMemo:"", createdBy:"（サンプル）", createdAt:nowIso(), updatedAt:nowIso(), version:1 },
    { id:newId(), title:"人間関係のモヤモヤを整理する、小さな3つのステップ", type:"テーマ解説（長尺）", pillar:"コミュニケーション術",
      audience:"職場の人間関係に疲れている人", summary:"相手を変える話ではなく、自分の受け取り方と伝え方を小さく整える回。",
      status:"候補", assignee:"", due:"", links:"", seminarMemo:"",
      planApproval:{state:"none"}, publishApproval:{state:"none"}, approvalHistory:"",
      videoUrl:"", publishedAt:"", viewsMemo:"", createdBy:"（サンプル）", createdAt:nowIso(), updatedAt:nowIso(), version:1 }
  ];
}
function loadDemo(){
  try{
    var raw = localStorage.getItem(LS_KEY);
    if(raw){ state.ideas = JSON.parse(raw); return; }
  }catch(e){}
  state.ideas = seedIdeas(); saveDemo();
}
function saveDemo(){
  try{ localStorage.setItem(LS_KEY, JSON.stringify(state.ideas)); }catch(e){}
  setSave("保存しました（デモ）");
}

/* ---------- Firebase ---------- */
var db=null, auth=null;
function initFirebase(){
  if(!window.FIREBASE_CONFIG || !window.firebase) return false;
  try{
    firebase.initializeApp(window.FIREBASE_CONFIG);
    auth = firebase.auth(); db = firebase.firestore();
    return true;
  }catch(e){ console.error(e); return false; }
}
function startLive(){
  state.mode = "live";
  auth.onAuthStateChanged(function(user){
    if(!user){ showLogin(); return; }
    state.user = { email:user.email, name:user.displayName||user.email, photo:user.photoURL||"" };
    $("userChip").classList.remove("hidden");
    $("userPhoto").src = state.user.photo;
    $("userName").textContent = state.user.name;
    $("logoutBtn").classList.remove("hidden");
    $("loginBtn").classList.add("hidden");
    // メンバー確認
    db.collection("members").doc(user.email).get().then(function(doc){
      if(!doc.exists){
        state.role = null;
        $("pendingEmail").textContent = user.email;
        $("pendingNotice").classList.add("show");
        $("appMain").classList.add("hidden");
        $("quickAddBtn").classList.add("hidden");
        $("loginScreen").classList.add("hidden");
        return;
      }
      state.role = (doc.data() && doc.data().role) || "member";
      $("pendingNotice").classList.remove("show");
      showApp();
      if(state.unsub) state.unsub();
      state.unsub = db.collection("ideas").orderBy("updatedAt","desc").onSnapshot(function(snap){
        state.ideas = snap.docs.map(function(d){ var x=d.data(); x.id=d.id; return x; });
        render();
        setSave("共有データと同期済み");
      }, function(err){ console.error(err); toast("データの読み込みでエラーがありました"); });
    }).catch(function(err){ console.error(err); toast("メンバー確認でエラーがありました"); });
  });
}
function signIn(){
  if(state.mode==="live" && auth){
    var provider = new firebase.auth.GoogleAuthProvider();
    auth.signInWithPopup(provider).catch(function(){ auth.signInWithRedirect(provider); });
  } else {
    showApp();
  }
}
function signOut(){ if(auth) auth.signOut(); location.reload(); }

function showLogin(){
  $("loginScreen").classList.remove("hidden");
  $("appMain").classList.add("hidden");
  $("quickAddBtn").classList.add("hidden");
  $("loginBtn").classList.remove("hidden");
}
function showApp(){
  $("loginScreen").classList.add("hidden");
  $("appMain").classList.remove("hidden");
  $("quickAddBtn").classList.remove("hidden");
  render();
}

/* ---------- 保存（デモ／本番 共通インターフェース） ---------- */
function persistCreate(idea){
  if(state.mode==="live"){
    setSave("保存中…");
    return db.collection("ideas").add(idea).then(function(){ setSave("保存しました"); })
      .catch(function(e){ console.error(e); toast("保存に失敗しました。通信を確認してもう一度お試しください"); });
  }
  state.ideas.unshift(idea); saveDemo(); render(); return Promise.resolve();
}
function newIdea(){
  return { title:"", type:TYPES[0], pillar:PILLARS[3], audience:"", summary:"",
    status:"候補", assignee:"", due:"", links:"", seminarMemo:"",
    planApproval:{state:"none"}, publishApproval:{state:"none"}, approvalHistory:"",
    historyLog: todayStr()+" 登録（"+meName()+"）",
    videoUrl:"", publishedAt:"", viewsMemo:"",
    createdBy: meEmail() || (state.mode==="demo" ? "（デモ）" : ""), createdByName: meName(),
    createdAt:nowIso(), updatedAt:nowIso(), version:1 };
}
function persistAdd(idea){ return persistCreate(idea); }
function persistUpdate(id, fields){
  fields.updatedAt = nowIso();
  if(fields.updatedBy===undefined){ fields.updatedBy = meEmail(); fields.updatedByName = meName(); }
  if(state.mode==="live"){
    setSave("保存中…");
    var ref = db.collection("ideas").doc(id);
    return db.runTransaction(function(tx){
      return tx.get(ref).then(function(doc){
        if(!doc.exists) throw new Error("not found");
        var cur = doc.data();
        if(typeof fields.version==="number" && typeof cur.version==="number" && fields.version !== cur.version){
          throw new Error("conflict");
        }
        fields.version = (cur.version||1) + 1;
        tx.update(ref, fields);
      });
    }).then(function(){ setSave("保存しました"); })
    .catch(function(e){
      console.error(e);
      if(e && e.message==="conflict"){ toast("他の人が先に更新しました。最新の内容を確認してから、もう一度保存してください"); }
      else toast("保存に失敗しました。通信を確認してもう一度お試しください");
    });
  }
  for(var i=0;i<state.ideas.length;i++){
    if(state.ideas[i].id===id){ Object.assign(state.ideas[i], fields); state.ideas[i].version=(state.ideas[i].version||1)+1; break; }
  }
  saveDemo(); render(); return Promise.resolve();
}
function persistDelete(id){
  if(state.mode==="live"){
    return db.collection("ideas").doc(id).delete().catch(function(e){ console.error(e); toast("削除に失敗しました"); });
  }
  state.ideas = state.ideas.filter(function(x){ return x.id!==id; });
  saveDemo(); render(); return Promise.resolve();
}

/* ---------- 描画 ---------- */
function filtered(){
  var q = $("q").value.trim().toLowerCase();
  var ft = $("fType").value, fp = $("fPillar").value, fa = $("fAssignee").value, fc = $("fCreator").value;
  return state.ideas.filter(function(x){
    if(ft && x.type!==ft) return false;
    if(fp && x.pillar!==fp) return false;
    if(fa && (x.assignee||"")!==fa) return false;
    if(fc && creatorLabel(x)!==fc) return false;
    var qf = state.quickFilter;
    if(qf==="approval"){
      var pa2 = x.planApproval||{state:"none"}, pu2 = x.publishApproval||{state:"none"};
      if(pa2.state!=="requested" && pu2.state!=="requested") return false;
    } else if(qf==="due"){
      if(x.status==="公開済み" || x.status==="見送り" || !x.due) return false;
      var dd = Math.round((new Date(x.due+"T00:00:00") - new Date(new Date().setHours(0,0,0,0)))/86400000);
      if(dd > 7) return false;
    } else if(qf==="mine"){
      if(!((x.createdBy && x.createdBy===meEmail()) || creatorLabel(x)===meName())) return false;
    } else if(qf==="published"){
      if(x.status!=="公開済み") return false;
    }
    if(q){
      var hay = ((x.title||"")+" "+(x.summary||"")+" "+(x.audience||"")+" "+creatorLabel(x)+" "+(x.createdBy||"")).toLowerCase();
      if(hay.indexOf(q)<0) return false;
    }
    return true;
  });
}
function approvalTags(x){
  var out = "";
  var pa = x.planApproval||{state:"none"}, pu = x.publishApproval||{state:"none"};
  if(pa.state==="requested" || pu.state==="requested") out += '<span class="tag warn">承認待ち</span>';
  if(pa.state==="rejected" || pu.state==="rejected") out += '<span class="tag warn">差し戻しあり</span>';
  if(x.status==="公開済み" ) out += '<span class="tag ok">公開済み</span>';
  else if(pa.state==="approved" && pu.state==="approved") out += '<span class="tag ok">公開OK</span>';
  else if(pa.state==="approved") out += '<span class="tag ok">企画承認済み</span>';
  return out;
}
function dueBadge(x){
  if(!x.due) return "";
  if(x.status==="公開済み" || x.status==="見送り") return "";
  var due = new Date(x.due+"T00:00:00");
  var now = new Date(); now.setHours(0,0,0,0);
  var days = Math.round((due - now)/86400000);
  if(days < 0) return '<span class="tag warn">期限超過</span>';
  if(days === 0) return '<span class="tag soon">今日まで</span>';
  if(days <= 3) return '<span class="tag soon">あと' + days + '日</span>';
  return "";
}
function prodReqTag(x){ return (x.productionRequest && x.productionRequest.at) ? '<span class="tag ok">制作依頼済み</span>' : ""; }
function voteTag(x){ var n = x.votes? Object.keys(x.votes).length : 0; return n? '<span class="tag">推し '+n+"</span>" : ""; }
function cardHtml(x){
  var meta = "<span>登録：" + esc(creatorLabel(x)) + "</span>";
  if(x.comments && x.comments.length) meta += "<span>コメント " + x.comments.length + "</span>";
  if(x.assignee) meta += "<span>担当：" + esc(x.assignee) + "</span>";
  if(x.due) meta += "<span>期限：" + esc(x.due) + "</span>";
  if(x.ytViews!==null && x.ytViews!==undefined && x.ytViews!=="") meta += "<span>\u25B6 " + Number(x.ytViews).toLocaleString() + "回</span>";
  return '<div class="card" data-id="'+esc(x.id)+'">'
    + '<p class="t">'+esc(x.title)+'</p>'
    + '<div class="tags"><span class="tag type">'+esc(x.type||"")+'</span>'
    + (x.pillar?'<span class="tag">'+esc(x.pillar)+'</span>':"")
    + approvalTags(x) + prodReqTag(x) + voteTag(x) + dueBadge(x) + '</div>'
    + (meta?'<div class="meta">'+meta+'</div>':"")
    + '</div>';
}
function render(){
  Array.prototype.forEach.call(document.querySelectorAll("#quickFilters button"), function(b){ b.classList.toggle("on", b.getAttribute("data-qf")===state.quickFilter); });
  var items = filtered();
  // ボード
  var board = $("board"); board.innerHTML = "";
  STATUSES.forEach(function(st){
    var col = document.createElement("div"); col.className="col";
    var list = items.filter(function(x){ return (x.status||"候補")===st; });
    col.innerHTML = "<h3>"+esc(st)+'<span class="count">'+list.length+"</span></h3>"
      + (list.length? list.map(cardHtml).join("") : '<div class="empty">まだありません</div>');
    board.appendChild(col);
  });
  // 一覧
  var tb = $("listBody"); tb.innerHTML = "";
  items.forEach(function(x){
    var tr = document.createElement("tr"); tr.setAttribute("data-id", x.id);
    tr.innerHTML = "<td><strong>"+esc(x.title)+"</strong></td><td>"+esc(x.type||"")+"</td><td>"+esc(x.pillar||"")+"</td><td>"+esc(x.status||"候補")+"</td><td>"+esc(x.assignee||"")+"</td><td>"+esc(creatorLabel(x))+"</td><td>"+esc(x.due||"")+"</td><td>"+esc(approvalLabel(x.planApproval))+"／"+esc(approvalLabel(x.publishApproval))+"</td>";
    tb.appendChild(tr);
  });
  // 担当フィルター再構築
  var fa = $("fAssignee"); var cur = fa.value;
  var names = {};
  state.ideas.forEach(function(x){ if(x.assignee) names[x.assignee]=1; });
  fa.innerHTML = '<option value="">担当：すべて</option>' + Object.keys(names).sort().map(function(n){ return '<option'+(n===cur?" selected":"")+'>'+esc(n)+"</option>"; }).join("");
  // 登録者フィルター再構築
  var fcr = $("fCreator"); var curC = fcr.value;
  var creators = {};
  state.ideas.forEach(function(x){ creators[creatorLabel(x)]=1; });
  fcr.innerHTML = '<option value="">登録者：すべて</option>' + Object.keys(creators).sort().map(function(n){ return '<option'+(n===curC?" selected":"")+'>'+esc(n)+"</option>"; }).join("");
  // クリック
  Array.prototype.forEach.call(document.querySelectorAll("[data-id]"), function(el){
    el.addEventListener("click", function(){ openDrawer(el.getAttribute("data-id")); });
  });
  // 状態ジャンプ（スマホ用チップ）
  var nav = $("colNav");
  if(nav){
    nav.innerHTML = "";
    STATUSES.forEach(function(st, idx){
      var n = items.filter(function(x){ return (x.status||"候補")===st; }).length;
      var btn = document.createElement("button");
      btn.innerHTML = esc(st) + " <b>" + n + "</b>";
      btn.addEventListener("click", function(){
        state.view = "board"; render();
        var col = $("board").children[idx];
        if(col) col.scrollIntoView({ behavior:"smooth", inline:"start", block:"nearest" });
      });
      nav.appendChild(btn);
    });
    nav.style.display = state.view==="board" ? "" : "none";
  }
  // 公開済みの集計
  var sl = $("statsLine");
  if(sl){
    var pubs = state.ideas.filter(function(x){ return x.status==="公開済み"; });
    var total = 0, hasViews = false;
    pubs.forEach(function(x){ if(x.ytViews!==null && x.ytViews!==undefined && x.ytViews!==""){ total += Number(x.ytViews)||0; hasViews = true; } });
    sl.textContent = pubs.length ? ("公開済み " + pubs.length + "本" + (hasViews ? "／合計 ▶ " + total.toLocaleString() + "回（YouTube同期時点）" : "")) : "";
  }
  $("board").style.display = state.view==="board" ? "flex" : "none";
  $("listwrap").style.display = state.view==="list" ? "block" : "none";
  $("vBoard").classList.toggle("on", state.view==="board");
  $("vList").classList.toggle("on", state.view==="list");
}

/* ---------- Muse連携：制作依頼文 ---------- */
function buildBrief(x){
  var lines = [];
  lines.push("【YouTube企画 制作依頼】");
  lines.push("タイトル案：" + (x.title||""));
  lines.push("型：" + (x.type||"") + "／柱：" + (x.pillar||""));
  if(x.audience) lines.push("対象：" + x.audience);
  if(x.summary) lines.push("概要：" + x.summary);
  if(x.assignee) lines.push("担当：" + x.assignee);
  if(x.due) lines.push("期限：" + x.due);
  if(x.seminarMemo) lines.push("セミナー連動メモ：" + x.seminarMemo);
  if(x.links) lines.push("関連リンク：" + x.links);
  lines.push("ボードの状態：" + (x.status||"候補"));
  lines.push("");
  lines.push("この企画で動画制作を進めてください。まず台本案を作り、確認に出してください。公開は最終確認のあとです。");
  return lines.join("\n");
}

/* ---------- 詳細ドロワー ---------- */
function fieldText(id,label,val,ph){ return '<div class="field"><label for="'+id+'">'+label+'</label><input id="'+id+'" value="'+esc(val||"")+'" placeholder="'+esc(ph||"")+'"></div>'; }
function fieldArea(id,label,val,ph){ return '<div class="field"><label for="'+id+'">'+label+'</label><textarea id="'+id+'" placeholder="'+esc(ph||"")+'">'+esc(val||"")+'</textarea></div>'; }
function fieldSel(id,label,opts,val){
  var o = opts.map(function(v){ return '<option value="'+esc(v)+'"'+(v===val?" selected":"")+">"+esc(v)+"</option>"; }).join("");
  return '<div class="field"><label for="'+id+'">'+label+'</label><select id="'+id+'">'+o+"</select></div>";
}
function approvalBox(kind, label, a){
  a = a||{state:"none"};
  var isAdmin = state.mode==="demo" || state.role==="admin";
  var html = '<div class="approval-box"><h4>'+label+'：<span class="status-pill '+approvalClass(a)+'">'+approvalLabel(a)+"</span></h4>";
  if(a.by) html += '<div class="history">最終更新：'+esc(a.by)+"／"+esc((a.at||"").slice(0,16).replace("T"," "))+"</div>";
  if(a.state==="rejected" && a.reason) html += '<div class="history">差し戻しの理由：'+esc(a.reason)+"</div>";
  html += '<div class="row">';
  if(!isAdmin){
    html += '<button class="btn small" data-appr="'+kind+':request">承認を依頼する</button>';
  } else {
    html += '<button class="btn small primary" data-appr="'+kind+':approve">承認する</button>';
    html += '<button class="btn small danger" data-appr="'+kind+':reject">差し戻す</button>';
    if(state.mode==="demo") html += '<span class="history">※デモモードでは全員が承認ボタンを押せます</span>';
  }
  html += "</div></div>";
  return html;
}
function openDrawer(id){
  var x = null;
  state.ideas.forEach(function(it){ if(it.id===id) x=it; });
  if(!x) return;
  state.currentId = id;
  var votes = x.votes||{}; var voteCount = Object.keys(votes).length;
  var myKey = meEmail()||"demo"; var iVoted = !!votes[myKey];
  var comments = x.comments||[];
  var commentsHtml = comments.length ? comments.map(function(c){ return "<div><strong>"+esc(c.name||c.by||"")+"</strong> <span style=\"color:#8a7a63\">"+esc((c.at||"").slice(0,10))+"</span><br>"+esc(c.text)+"</div>"; }).join('<hr style="border:none;border-top:1px dashed #e5d9c8;margin:6px 0">') : "まだコメントはありません";
  var b = $("drawerBody");
  b.innerHTML =
      fieldText("dTitle","タイトル案",x.title)
    + '<div class="grid2">'
    + fieldSel("dType","動画の型",TYPES,x.type||TYPES[0])
    + fieldSel("dPillar","柱",PILLARS,x.pillar||PILLARS[3])
    + "</div>"
    + fieldText("dAudience","対象（誰に向けた動画か）",x.audience)
    + fieldArea("dSummary","概要",x.summary)
    + '<div class="grid2">'
    + fieldSel("dStatus","状態",STATUSES,x.status||"候補")
    + fieldText("dAssignee","担当",x.assignee,"例：真衣")
    + "</div>"
    + '<div class="grid2">'
    + '<div class="field"><label for="dDue">期限</label><input id="dDue" type="date" value="'+esc(x.due||"")+'"></div>'
    + fieldText("dLinks","関連リンク（台本・素材など）",x.links)
    + "</div>"
    + fieldArea("dSeminar","セミナー連動メモ（元セミナー・該当の時間帯など）",x.seminarMemo)
    + approvalBox("plan","企画承認（制作へ進めてよいか）",x.planApproval)
    + approvalBox("publish","公開承認（最終の動画・タイトル・概要欄の確認）",x.publishApproval)
    + (x.approvalHistory ? '<div class="field"><label>承認の履歴</label><div class="history">'+esc(x.approvalHistory)+"</div></div>" : "")
    + '<div class="grid2">'
    + fieldText("dVideoUrl","公開した動画のURL",x.videoUrl)
    + '<div class="field"><label for="dPublishedAt">公開日</label><input id="dPublishedAt" type="date" value="'+esc(x.publishedAt||"")+'"></div>'
    + "</div>"
    + fieldArea("dViews","再生数のメモ（数字と確認した日）",x.viewsMemo,"例：公開1週間で 320回（2027-01-10確認）")
    + (x.ytViews!==null && x.ytViews!==undefined && x.ytViews!=="" ? '<div class="field"><label>再生数（YouTubeから自動取得）</label><div style="font-size:14px;padding:4px 0">\u25B6 ' + Number(x.ytViews).toLocaleString() + '回' + (x.ytSyncedAt ? ' <span style="color:#8a7a63;font-size:12px">（' + esc(x.ytSyncedAt.slice(0,10)) + '時点）</span>' : '') + '</div></div>' : "")
    + (x.prevYtViews!==null && x.prevYtViews!==undefined && x.ytViews!=="" && x.ytViews!==null && x.ytViews!==undefined && Number(x.ytViews)>Number(x.prevYtViews) ? '<div class="history">再生数の伸び：前回の同期から +'+(Number(x.ytViews)-Number(x.prevYtViews)).toLocaleString()+'回</div>' : "")
    + '<div class="approval-box"><h4>Muse連携（制作への橋渡し）</h4>'
    + '<div class="row"><button class="btn small" id="briefBtn">制作依頼文を作る</button>'
    + (x.productionRequest && x.productionRequest.at ? '<button class="btn small" id="reqBtn">依頼済みを取り消す</button>' : '<button class="btn small primary" id="reqBtn">制作を依頼する</button>')
    + "</div>"
    + (x.productionRequest && x.productionRequest.at ? '<div class="history">依頼済み：'+esc(x.productionRequest.name||x.productionRequest.by||"")+"／"+esc((x.productionRequest.at||"").slice(0,10))+"</div>" : "")
    + '<div class="history">「制作依頼文を作る」で企画の要点をまとめた文面が出ます。そのままGitHubのIssueとして開くと、Museが拾って制作に回します。</div></div>'
    + '<div class="approval-box"><h4>みんなの反応</h4><div class="row">'
    + '<button class="btn small" id="voteBtn">'+(iVoted?"推しを取り消す":"この企画を推す")+(voteCount?"（推し "+voteCount+"）":"")+"</button></div>"
    + '<div class="field" style="margin-top:10px"><label>コメント</label><div class="history">'+commentsHtml+"</div></div>"
    + '<div class="field"><textarea id="dComment" placeholder="感想や補足を書く"></textarea></div>'
    + '<div class="row"><button class="btn small" id="commentBtn">コメントを投稿</button></div></div>'
    + '<div class="history">登録：'+esc(creatorLabel(x))+(x.createdBy&&x.createdByName?"（"+esc(x.createdBy)+"）":"")+"／"+esc((x.createdAt||"").slice(0,10))+(updaterLabel(x)?"　最終更新："+esc(updaterLabel(x)):"")+"／"+esc((x.updatedAt||"").slice(0,16).replace("T"," "))+"</div>"
    + (x.historyLog ? '<div class="field"><label>変更の履歴</label><div class="history">'+esc(x.historyLog)+"</div></div>" : "");
  $("deleteBtn").classList.toggle("hidden", !(state.mode==="demo" || state.role==="admin"));
  $("overlay").classList.add("open");
  $("drawer").classList.add("open");
  Array.prototype.forEach.call(b.querySelectorAll("[data-appr]"), function(btn){
    btn.addEventListener("click", function(){ handleApproval(btn.getAttribute("data-appr"), x); });
  });
  var briefBtn = $("briefBtn");
  if(briefBtn) briefBtn.addEventListener("click", function(){
    var brief = buildBrief(x);
    uiModal({ title:"制作依頼文", bodyText:"この文面でGitHubのIssueを開くと、Museが拾って制作に回します。文面はそのままコピーもできます。", inputLabel:"依頼文", inputValue:brief, okText:"GitHubで依頼を開く",
      onOk: function(v){
        var url = "https://github.com/freeplanets001/jinsei-youtube-planner/issues/new?title=" + encodeURIComponent("【制作依頼】"+(x.title||"")) + "&body=" + encodeURIComponent(v||brief);
        window.open(url, "_blank");
      }});
  });
  var reqBtn = $("reqBtn");
  if(reqBtn) reqBtn.addEventListener("click", function(){
    if(x.productionRequest && x.productionRequest.at){
      persistUpdate(x.id, { productionRequest:null, version:x.version||1 }).then(function(){ toast("依頼済みを取り消しました"); closeDrawer(); });
    } else {
      var hl2 = x.historyLog||""; var line2 = todayStr()+" 制作を依頼（"+meName()+"）"; hl2 = hl2? hl2+"\n"+line2 : line2;
      persistUpdate(x.id, { productionRequest:{ by:meEmail(), name:meName(), at:nowIso() }, historyLog:hl2, version:x.version||1 }).then(function(){ toast("制作を依頼済みにしました"); closeDrawer(); });
    }
  });
  var voteBtn = $("voteBtn");
  if(voteBtn) voteBtn.addEventListener("click", function(){
    var nv = Object.assign({}, x.votes||{});
    if(nv[myKey]) delete nv[myKey]; else nv[myKey] = meName();
    persistUpdate(x.id, { votes:nv, version:x.version||1 }).then(function(){ toast("反映しました"); closeDrawer(); });
  });
  var commentBtn = $("commentBtn");
  if(commentBtn) commentBtn.addEventListener("click", function(){
    var text = $("dComment").value.trim();
    if(!text){ toast("コメントを書いてください"); return; }
    var nc = (x.comments||[]).concat([{ by:meEmail(), name:meName(), at:nowIso(), text:text }]);
    persistUpdate(x.id, { comments:nc, version:x.version||1 }).then(function(){ toast("コメントを投稿しました"); closeDrawer(); });
  });
}
function closeDrawer(){
  $("overlay").classList.remove("open");
  $("drawer").classList.remove("open");
  state.currentId = null;
}
function collectFields(x){
  return {
    title: $("dTitle").value.trim(),
    type: $("dType").value, pillar: $("dPillar").value,
    audience: $("dAudience").value.trim(), summary: $("dSummary").value.trim(),
    status: $("dStatus").value, assignee: $("dAssignee").value.trim(),
    due: $("dDue").value, links: $("dLinks").value.trim(),
    seminarMemo: $("dSeminar").value.trim(),
    videoUrl: $("dVideoUrl").value.trim(), publishedAt: $("dPublishedAt").value,
    viewsMemo: $("dViews").value.trim(),
    version: x.version||1
  };
}
function handleApproval(spec, x){
  var parts = spec.split(":"); var kind = parts[0], action = parts[1];
  var key = kind==="plan" ? "planApproval" : "publishApproval";
  var label = kind==="plan" ? "企画承認" : "公開承認";
  var me = state.mode==="demo" ? "（デモ）" : (state.user? state.user.email : "");
  var cur = Object.assign({}, x[key]||{state:"none"});
  var histLine = "";
  if(action==="request"){
    cur = { state:"requested", by:me, at:nowIso() };
    histLine = todayStr()+" "+label+"：承認を依頼（"+me+"）";
  } else if(action==="approve"){
    cur = { state:"approved", by:me, at:nowIso() };
    histLine = todayStr()+" "+label+"：承認（"+me+"）";
  } else if(action==="reject"){
    uiModal({ title: label+"を差し戻す", inputLabel:"差し戻しの理由（任意）", okText:"差し戻す", danger:true,
      onOk: function(reason){
        var fields2 = collectFields(x);
        fields2[key] = { state:"rejected", by:me, at:nowIso(), reason:(reason||"").trim() };
        if(state.mode==="demo" || state.role==="admin"){ fields2.approvalHistory = ((x.approvalHistory||"") + (x.approvalHistory?"\n":"") + todayStr()+" "+label+"：差し戻し（"+me+"）"+(reason && reason.trim()? "／"+reason.trim() : "")); }
        persistUpdate(x.id, fields2).then(function(){ toast(label+"を差し戻しました"); closeDrawer(); });
      }});
    return;
  }
  var fields = collectFields(x);
  fields[key] = cur;
  // メンバーの更新では承認履歴フィールドを書き換えない（権限ルールで承認まわりは管理者のみ変更可のため）
  if(state.mode==="demo" || state.role==="admin"){ fields.approvalHistory = ((x.approvalHistory||"") + (x.approvalHistory?"\n":"") + histLine); }
  // 承認したら状態も進める（企画承認→企画中、公開承認→公開済み）
  if(action==="approve" && kind==="plan" && fields.status==="候補") fields.status = "企画中";
  if(action==="approve" && kind==="publish") fields.status = "公開済み";
  persistUpdate(x.id, fields).then(function(){ toast(label+"を更新しました"); closeDrawer(); });
}


/* ---------- 汎用モーダル（ブラウザ標準ダイアログの置き換え） ---------- */
function uiModal(opts){
  // opts: {title, bodyText, inputLabel, inputValue, okText, danger, onOk(value)}
  var old = document.getElementById("uiModal");
  if(old) old.remove();
  var wrap = document.createElement("div");
  wrap.id = "uiModal";
  wrap.style.cssText = "position:fixed;inset:0;z-index:80;background:rgba(28,17,10,.5);display:flex;align-items:center;justify-content:center;padding:16px";
  var inputHtml = "";
  if(opts.inputLabel){
    inputHtml = '<div class="field" style="margin-top:10px"><label>'+esc(opts.inputLabel)+'</label><textarea id="uiModalInput" style="min-height:56px;width:100%;padding:9px 10px;border:1px solid var(--line);border-radius:10px">'+esc(opts.inputValue||"")+"</textarea></div>";
  }
  wrap.innerHTML = '<div style="background:var(--surface);border-radius:16px;max-width:420px;width:100%;padding:18px">'
    + '<h3 style="margin:0 0 8px;font-size:16px">'+esc(opts.title)+"</h3>"
    + (opts.bodyText ? '<p style="margin:0;font-size:14px;color:var(--muted)">'+esc(opts.bodyText)+"</p>" : "")
    + inputHtml
    + '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">'
    + '<button class="btn" id="uiModalCancel">やめる</button>'
    + '<button class="btn '+(opts.danger?"danger":"primary")+'" id="uiModalOk">'+esc(opts.okText||"OK")+"</button>"
    + "</div></div>";
  document.body.appendChild(wrap);
  function close(){ wrap.remove(); }
  wrap.querySelector("#uiModalCancel").addEventListener("click", close);
  wrap.addEventListener("click", function(e){ if(e.target===wrap) close(); });
  wrap.querySelector("#uiModalOk").addEventListener("click", function(){
    var v = opts.inputLabel ? wrap.querySelector("#uiModalInput").value : null;
    close(); opts.onOk(v);
  });
  var inp = wrap.querySelector("#uiModalInput");
  if(inp) inp.focus();
}


/* ---------- YouTube同期（読み取り専用） ---------- */
function extractVideoId(url){
  if(!url) return null;
  var m = String(url).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|live\/|embed\/))([\w-]{6,})/);
  return m ? m[1] : null;
}
function parseDuration(iso){
  var m = String(iso||"").match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if(!m) return 0;
  return (parseInt(m[1]||"0",10)*3600) + (parseInt(m[2]||"0",10)*60) + parseInt(m[3]||"0",10);
}
function ytFetch(path){
  return fetch("https://www.googleapis.com/youtube/v3/" + path + (path.indexOf("?")>=0?"&":"?") + "key=" + YT_API_KEY, { referrerPolicy: "origin" })
    .then(function(r){ if(!r.ok) throw new Error("YouTube API error " + r.status); return r.json(); });
}
var ytUnlinked = [];
function renderYtPanel(){
  var panel = document.getElementById("ytPanel");
  var list = document.getElementById("ytPanelList");
  if(!ytUnlinked.length){ panel.style.display = "none"; list.innerHTML = ""; return; }
  panel.style.display = "block";
  list.innerHTML = ytUnlinked.map(function(v, i){
    return '<div style="display:flex;gap:8px;align-items:center;padding:6px 0;border-top:1px dashed #e5d9c8">'
      + '<span style="flex:1;font-size:13px">' + esc(v.title) + ' <span style="color:#8a7a63">（' + Number(v.views).toLocaleString() + '回）</span></span>'
      + '<button class="btn small primary" data-yt-add="' + i + '">企画として登録</button></div>';
  }).join("");
  Array.prototype.forEach.call(list.querySelectorAll("[data-yt-add]"), function(btn){
    btn.addEventListener("click", function(){
      var v = ytUnlinked[parseInt(btn.getAttribute("data-yt-add"), 10)];
      var x = newIdea();
      x.title = v.title;
      x.type = v.durationSec <= 60 ? "Shorts" : "テーマ解説（長尺）";
      x.status = "公開済み";
      x.videoUrl = "https://www.youtube.com/watch?v=" + v.id;
      x.publishedAt = v.publishedAt ? v.publishedAt.slice(0,10) : "";
      x.ytViews = v.views;
      x.ytSyncedAt = nowIso();
      persistAdd(x).then(function(){
        ytUnlinked = ytUnlinked.filter(function(w){ return w.id !== v.id; });
        renderYtPanel(); toast("企画として登録しました");
      });
    });
  });
}
function syncYouTube(){
  if(state.mode === "demo"){ toast("デモモードでは同期できません"); return; }
  if(!YT_API_KEY){ toast("YouTube連携は準備中です"); return; }
  toast("YouTubeと同期しています…");
  ytFetch("channels?part=contentDetails&id=" + YT_CHANNEL_ID).then(function(d){
    var items = d.items || [];
    if(!items.length) throw new Error("チャンネルが見つかりません");
    var uploads = items[0].contentDetails.relatedPlaylists.uploads;
    return ytFetch("playlistItems?part=contentDetails&maxResults=50&playlistId=" + uploads)
      .catch(function(e){ if(String(e.message).indexOf("404")>=0) return { items: [] }; throw e; });
  }).then(function(d){
    var ids = (d.items || []).map(function(it){ return it.contentDetails.videoId; });
    if(!ids.length){ toast("チャンネルに動画がまだありません"); ytUnlinked = []; renderYtPanel(); return null; }
    return ytFetch("videos?part=snippet,statistics,contentDetails&id=" + ids.join(","));
  }).then(function(d){
    if(!d) return;
    var byId = {};
    (d.items || []).forEach(function(v){
      byId[v.id] = {
        id: v.id,
        title: v.snippet.title,
        views: v.statistics && v.statistics.viewCount !== undefined ? parseInt(v.statistics.viewCount, 10) : 0,
        publishedAt: v.snippet.publishedAt || "",
        durationSec: parseDuration(v.contentDetails && v.contentDetails.duration)
      };
    });
    var linkedIds = {};
    var jobs = [];
    state.ideas.forEach(function(x){
      var vid = extractVideoId(x.videoUrl);
      if(vid) linkedIds[vid] = true;
      if(vid && byId[vid] && String(x.ytViews===undefined?"":x.ytViews) !== String(byId[vid].views)){
        var upd = { ytViews: byId[vid].views, ytSyncedAt: nowIso() };
        if(x.ytViews!==undefined && x.ytViews!==null && x.ytViews!=="") upd.prevYtViews = x.ytViews;
        jobs.push(persistUpdate(x.id, upd));
      }
    });
    ytUnlinked = Object.keys(byId).map(function(k){ return byId[k]; }).filter(function(v){ return !linkedIds[v.id]; });
    return Promise.all(jobs).then(function(){
      renderYtPanel();
      toast("同期しました：動画" + Object.keys(byId).length + "本／再生数を更新 " + jobs.length + "件");
    });
  }).catch(function(e){
    toast("同期に失敗しました（" + e.message + "）");
  });
}

/* ---------- CSV ---------- */
function exportCsv(){
  var head = ["タイトル","型","柱","対象","概要","状態","担当","期限","企画承認","公開承認","動画URL","公開日","再生数メモ","登録者","登録日","最終更新者","最終更新日時"];
  function cell(v){ return '"'+String(v==null?"":v).replace(/"/g,'""')+'"'; }
  var lines = [head.map(cell).join(",")];
  state.ideas.forEach(function(x){
    lines.push([x.title,x.type,x.pillar,x.audience,x.summary,x.status,x.assignee,x.due,
      approvalLabel(x.planApproval),approvalLabel(x.publishApproval),x.videoUrl,x.publishedAt,x.viewsMemo,creatorLabel(x),(x.createdAt||"").slice(0,10),updaterLabel(x),(x.updatedAt||"").slice(0,16).replace("T"," ")].map(cell).join(","));
  });
  var blob = new Blob(["\ufeff"+lines.join("\r\n")], {type:"text/csv"});
  var a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "youtube-planner-" + todayStr() + ".csv";
  a.click();
  setTimeout(function(){ URL.revokeObjectURL(a.href); }, 2000);
  toast("CSVを書き出しました");
}

/* ---------- 初期化 ---------- */
function init(){
  // フィルター選択肢
  $("fType").innerHTML = '<option value="">型：すべて</option>' + TYPES.map(function(t){ return "<option>"+esc(t)+"</option>"; }).join("");
  $("fPillar").innerHTML = '<option value="">柱：すべて</option>' + PILLARS.map(function(t){ return "<option>"+esc(t)+"</option>"; }).join("");
  $("qaType").innerHTML = TYPES.map(function(t){ return "<option>"+esc(t)+"</option>"; }).join("");

  ["q","fType","fPillar","fAssignee","fCreator"].forEach(function(id){ $(id).addEventListener("input", render); $(id).addEventListener("change", render); });
  $("vBoard").addEventListener("click", function(){ state.view="board"; render(); });
  $("vList").addEventListener("click", function(){ state.view="list"; render(); });
  Array.prototype.forEach.call(document.querySelectorAll("#quickFilters button"), function(b){
    b.addEventListener("click", function(){ state.quickFilter = b.getAttribute("data-qf"); render(); });
  });
  $("exportBtn").addEventListener("click", exportCsv);
  $("ytSyncBtn").addEventListener("click", syncYouTube);
  $("loginBtn").addEventListener("click", signIn);
  $("loginBtn2").addEventListener("click", signIn);
  $("logoutBtn").addEventListener("click", signOut);
  $("quickAddBtn").addEventListener("click", function(){ $("qaTitle").value=""; $("qaMemo").value=""; $("quickModal").classList.add("open"); $("qaTitle").focus(); });
  $("qaCancel").addEventListener("click", function(){ $("quickModal").classList.remove("open"); });
  $("qaSubmit").addEventListener("click", function(){
    var title = $("qaTitle").value.trim();
    if(!title){ toast("タイトル案を入れてください"); return; }
    var idea = { title:title, type:$("qaType").value, pillar:"その他", audience:"", summary:$("qaMemo").value.trim(),
      status:"候補", assignee:"", due:"", links:"", seminarMemo:"",
      planApproval:{state:"none"}, publishApproval:{state:"none"}, approvalHistory:"",
      historyLog: todayStr()+" 登録（"+meName()+"）",
      videoUrl:"", publishedAt:"", viewsMemo:"",
      createdBy: state.mode==="demo" ? "（デモ）" : (state.user? state.user.email : ""),
      createdByName: meName(),
      createdAt:nowIso(), updatedAt:nowIso(), version:1 };
    persistCreate(idea).then(function(){ $("quickModal").classList.remove("open"); toast("ネタを追加しました"); });
  });
  $("closeDrawer").addEventListener("click", closeDrawer);
  $("overlay").addEventListener("click", closeDrawer);
  $("saveBtn").addEventListener("click", function(){
    if(!state.currentId) return;
    var x=null; state.ideas.forEach(function(it){ if(it.id===state.currentId) x=it; });
    if(!x) return;
    var fields = collectFields(x);
    if(!fields.title){ toast("タイトル案を入れてください"); return; }
    var logs = [];
    if(fields.status !== (x.status||"候補")) logs.push(todayStr()+" 状態："+(x.status||"候補")+"→"+fields.status+"（"+meName()+"）");
    if(fields.assignee !== (x.assignee||"")) logs.push(todayStr()+" 担当："+(x.assignee||"未設定")+"→"+(fields.assignee||"未設定")+"（"+meName()+"）");
    if(logs.length){ var hl = x.historyLog||""; logs.forEach(function(l){ hl = hl? hl+"\n"+l : l; }); fields.historyLog = hl; }
    persistUpdate(x.id, fields).then(function(){ toast("保存しました"); closeDrawer(); });
  });
  $("deleteBtn").addEventListener("click", function(){
    if(!state.currentId) return;
    var delId = state.currentId;
    uiModal({ title:"この企画を削除します", bodyText:"削除すると元に戻せません。", okText:"削除する", danger:true,
      onOk: function(){ persistDelete(delId).then(function(){ toast("削除しました"); closeDrawer(); }); } });
  });

  if(initFirebase()){
    $("demoNotice").classList.remove("show");
    startLive();
  } else {
    state.mode = "demo";
    $("demoNotice").classList.add("show");
    $("demoNotice").style.display = "block";
    loadDemo();
    showApp();
    setSave("デモモード");
  }

  if("serviceWorker" in navigator){ navigator.serviceWorker.register("sw.js").catch(function(){}); }
}
document.addEventListener("DOMContentLoaded", init);
})();
