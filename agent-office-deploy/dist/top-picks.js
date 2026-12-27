(() => {
  'use strict';
  const $ = id => document.getElementById('tp-' + id);
  const widgets = [
    ['Shortcuts','Launchers','Put your Agent Office capture and briefing shortcuts in one folder, then show it on your Home Screen.','https://support.apple.com/en-ca/guide/shortcuts/apd029b36d05/ios'],
    ['Scriptable','JavaScript','Build a compact status widget with a script. Start with a public feed before connecting private dashboards.','https://apps.apple.com/ca/app/scriptable/id1405459188'],
    ['Widgy','Custom layouts','Design a dashboard with date, weather and calendar information in one widget.','https://apps.apple.com/ca/app/widgy-widgets-home-lock-watch/id1524540481'],
    ['Widgetsmith','Personalization','Rotate photos or reminders and count down to project deadlines.','https://apps.apple.com/ca/app/widgetsmith/id1523682319'],
    ['Fantastical','Calendar','Keep upcoming shifts, appointments and project sessions in view.','https://apps.apple.com/ca/app/fantastical-calendar/id718043190'],
    ['CARROT Weather','Forecasts','Check the next few hours of weather before heading out.','https://apps.apple.com/ca/app/carrot-weather-alerts-radar/id961390574']
  ];
  const plugins = [
    ['Dataview',17,'Query note properties to build a table of projects, audits and open work.','dataview'],
    ['Templater',10,'Create reusable note templates for trade reviews and research briefs.','templater-obsidian'],
    ['Tasks',6,'Collect outstanding tasks and due dates from across your vault.','obsidian-tasks-plugin'],
    ['Kanban',4,'Move video ideas from research through recording and publishing.','obsidian-kanban'],
    ['Periodic Notes',3,'Organize daily reflections and weekly planning in dated notes.','periodic-notes'],
    ['Excalidraw',3,'Sketch connections between agents, services and repositories.','obsidian-excalidraw-plugin'],
    ['Linter',3,'Standardize Markdown formatting and metadata across your notes.','obsidian-linter'],
    ['Omnisearch',2,'Find an old idea or quote even when you forget the filename.','omnisearch']
  ].map(([name,count,info,id])=>[name,count+' mentions',info,'https://community.obsidian.md/plugins/'+id]);
  const shortcuts = [
    ['Add to last note','Capture','Append a quick thought to your most recent Apple Note.','add-to-last-note'],
    ['Set a Focus timer','Focus','Choose a Focus and an end time for a coding or reading session.','set-a-focus-timer'],
    ['YouTube Search','Discovery','Enter a topic to find tutorial videos or creator references.','youtube-search'],
    ['Summarize with ChatGPT','Reading','Send selected text to ChatGPT for a summary. Use only material you are comfortable sharing.','summarize-with-chatgpt'],
    ['Open a note','Notes','Jump to a frequently used note from your Home Screen.','open-a-note'],
    ['Save links on page to read later','Research','Collect links from a page for a later reading session.','save-links-on-page-to-read-later']
  ].map(([name,tag,info,slug])=>[name,tag,info,'https://matthewcassinelli.com/shortcuts/'+slug+'/']);
  const lists = {
    obsidian:['Obsidian','Top Obsidian plugins','Selected from the post author’s mention counts. These are mentions in one discussion, not download totals.','Reddit discussion','https://www.reddit.com/r/ObsidianMD/comments/1im4cfn/musthave_plugins/',plugins],
    widgets:['iOS widgets','Top iOS widgets','Our picks for automation, planning and custom Home Screens.','Shortcut widgets',widgets[0][3],widgets],
    shortcuts:['iOS Shortcuts','Top iOS Shortcuts','Selected workflows from Matthew Cassinelli’s collection. Review actions and permissions before adding any shortcut.','More shortcuts','https://www.macstories.net/shortcuts/',shortcuts],
    models:['HF Models','Hugging Face models','Ranked by downloads reported by the Hugging Face Hub.','Model directory','https://huggingface.co/models?sort=downloads'],
    spaces:['HF Spaces','Hugging Face Spaces','Interactive apps ranked by total likes on the Hub.','Spaces directory','https://huggingface.co/spaces?sort=likes'],
    github:['GitHub','New GitHub repositories','Most starred public projects created in the last 30 days. Excludes forks and archived projects.','GitHub Trending','https://github.com/trending'],
    saved:['Saved','Your saved picks','Bookmarks stay in this browser. Ranking figures reflect the time you saved each item.']
  };
  const make = (tag,text,cls) => {
    const el=document.createElement(tag);
    el.textContent=text;
    if (cls) el.className=cls;
    return el;
  };
  function link(title, url) {
    const a=make('a', title+' ↗');
    a.href=url;
    a.target='_blank';
    a.rel='noopener noreferrer';
    return a;
  }
  if ($('featured')) {
    for (const [name,tag,info,url] of widgets.slice(0,3)) {
      const box=make('article','','tp-feature');
      box.append(make('small',tag),link(name,url),make('p',info));
      $('featured').append(box);
    }
    return;
  }
  const storage='ao.top-picks.v1';
  let saved=[];
  try {
    const allowed=['github.com','community.obsidian.md','apps.apple.com','support.apple.com','matthewcassinelli.com','huggingface.co'];
    saved=JSON.parse(localStorage.getItem(storage)||'[]').filter(row=>{
      if (!Array.isArray(row) || row.length!==4 || !row.every(x=>typeof x==='string')) return false;
      const u=new URL(row[3]);
      return u.protocol==='https:' && allowed.includes(u.hostname);
    });
  } catch {}
  let kind, rows=[], stamp='', seq=0, volatile=false;
  const tabs={};
  for (const [id,[label]] of Object.entries(lists)) {
    const tab=make('a',label);
    tab.href='#'+id;
    $('tabs').append(tab);
    tabs[id]=tab;
  }
  function render() {
    const term=$('filter').value.trim().toLowerCase();
    const root=$('items');
    root.replaceChildren();
    tabs.saved.textContent='Saved ('+saved.length+')';
    let count=0;
    rows.forEach((item,index)=>{
      const [name,tag,info,url]=item;
      if (!item.slice(0,3).join(' ').toLowerCase().includes(term)) return;
      count++;
      const row=make('article','','tp-row');
      const copy=make('div','','tp-copy');
      copy.append(link(name,url));
      if (info) copy.append(make('p',info));
      const active=saved.some(r=>r[3]===url);
      const save=make('button',active?'Saved ✓':'Save','ao-btn ao-btn--sm');
      save.type='button';
      save.setAttribute('aria-label',(active?'Remove from saved: ':'Save: ')+name);
      save.setAttribute('aria-pressed',String(active));
      save.onclick=()=>{
        saved=active?saved.filter(r=>r[3]!==url):[item,...saved];
        try {localStorage.setItem(storage,JSON.stringify(saved));volatile=false;} catch {volatile=true;}
        if(kind==='saved') rows=saved;
        render();
        const buttons=root.querySelectorAll('button');
        (buttons[Math.min(countAtClick,buttons.length-1)]||$('filter')).focus({preventScroll:true});
      };
      const countAtClick=count-1;
      row.append(make('span',String(index+1).padStart(2,'0'),'tp-num'),copy,make('span',tag,'tp-tag'),save);
      root.append(row);
    });
    if (!count) root.append(make('p',rows.length?'No matches. Try a different filter.':kind==='saved'?'Use Save beside a pick to keep it here.':'This list is unavailable. Open the source above or try again later.'));
    $('status').textContent=[count+' of '+rows.length,stamp].filter(Boolean).join(' · ');
    $('note').textContent=volatile?'Browser storage unavailable. Changes will not survive a reload.':kind==='shortcuts'?'Links open the creator’s instructions. Some shortcuts may require membership or additional apps.':'';
  }
  async function show() {
    const requested=location.hash.slice(1);
    kind=Object.hasOwn(lists,requested)?requested:'obsidian';
    const token=++seq;
    for(const id of Object.keys(tabs)) {
      if(id===kind) tabs[id].setAttribute('aria-current','page');
      else tabs[id].removeAttribute('aria-current');
    }
    const [,title,about,label,href,items]=lists[kind];
    $('title').textContent=title;
    $('about').textContent=about;
    $('source').hidden=!href;
    if(href){ $('source').href=href; $('source').textContent=label+' ↗'; }
    $('filter').value='';
    stamp='';
    rows=kind==='saved'?saved:items||[];
    $('filter').disabled=false;
    if(items || kind==='saved') return render();
    $('filter').disabled=true;
    $('items').replaceChildren();
    $('note').textContent='';
    $('status').textContent='Loading rankings…';
    try {
      const res=await fetch('/api/top-picks?list='+kind,{signal:AbortSignal.timeout(12000)});
      if(!res.ok) throw new Error();
      const data=await res.json();
      if(token!==seq) return;
      const unit={models:'downloads',spaces:'likes',github:'stars'}[kind];
      rows=data.items.map(r=>[r.name,r.score.toLocaleString()+' '+unit,r.info,r.url]);
      if(data.updated) stamp=(data.stale?'Last available ':'Checked ')+new Date(data.updated).toLocaleString();
    } catch { if(token!==seq) return; }
    $('filter').disabled=false;
    render();
  }
  $('filter').oninput=render;
  window.addEventListener('hashchange',show);
  show();
})();
