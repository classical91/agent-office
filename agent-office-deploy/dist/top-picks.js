(() => {
  'use strict';
  const $ = id => document.getElementById('tp-' + id);
  const widgets = [
    ['Weather · Hourly Forecast','Apple','See when rain starts and how temperatures change over the next few hours.','https://support.apple.com/en-ca/guide/iphone/iph8bf15cb61/ios'],
    ['Batteries · Device Levels','Apple','Check your iPhone, AirPods and other connected accessories in one place.','https://support.apple.com/en-ca/guide/iphone/iph4747a74a9/ios'],
    ['Calendar · Up Next','Apple','See your next appointment, its start time and location.','https://support.apple.com/en-ca/118610'],
    ['Reminders · Today','Apple','Check off due tasks from your Home Screen.'],
    ['Fitness · Activity Rings','Apple','Track how close you are to closing your daily rings.'],
    ['Spotify · Recently Played','Spotify','Reopen recent playlists, albums or podcasts.'],
    ['Photos · Album','Apple','Rotate photos from a specific album instead of your entire library.'],
    ['Shortcuts · Folder','Apple','Run several favourite shortcuts from a single widget.','https://support.apple.com/en-ca/guide/shortcuts/apd029b36d05/ios'],
    ['Clock · World Clock','Apple','Compare local time with New York, London and Tokyo.'],
    ['Music · Recently Played','Apple','Return to a recent album or playlist in Apple Music.'],
    ['Notes · Single Note','Apple','Keep a shopping list, affirmation or project outline visible.'],
    ['Google Calendar · Schedule','Google','See upcoming events from your Google calendars.'],
    ['Stocks · Watchlist','Apple','Follow price changes for the symbols in a selected watchlist.'],
    ['Pedometer++ · Daily Steps','Pedometer++','See your step count and progress toward a daily goal.'],
    ['Home · Accessories','Apple','Control favourite lights, plugs and scenes from the Home Screen.'],
    ['Podcasts · Up Next','Apple','Resume the next episode in your listening queue.'],
    ['Outlook · Agenda','Microsoft','Preview work meetings and appointment times.'],
    ['News · Today','Apple','Scan current headlines and open a story to read it.'],
    ['Streaks · Habits','Streaks','Track routines like journaling or stretching and see what is left today.'],
    ['Flighty · Flight Status','Flighty','Check upcoming flight times, delays and gate changes.']
  ].map(([name,tag,info,url=''])=>[name,tag,info,url]);
  const plugins = [
    ['Dataview',17,'Query note properties to build a table of projects, audits and open work.','dataview'],
    ['Templater',10,'Create reusable note templates for trade reviews and research briefs.','templater-obsidian'],
    ['Tasks',6,'Collect outstanding tasks and due dates from across your vault.','obsidian-tasks-plugin'],
    ['Kanban',4,'Move video ideas from research through recording and publishing.','obsidian-kanban'],
    ['Natural Language Dates',3,'Turn phrases like next Friday into dates and daily note links.','nldates-obsidian'],
    ['Periodic Notes',3,'Organize daily reflections and weekly planning in dated notes.','periodic-notes'],
    ['Style Settings',3,'Adjust supported themes and snippets from a settings panel.','obsidian-style-settings'],
    ['Excalidraw',3,'Sketch connections between agents, services and repositories.','obsidian-excalidraw-plugin'],
    ['Linter',3,'Standardize Markdown formatting and metadata across your notes.','obsidian-linter'],
    ['Image Converter',3,'Resize and convert images when adding screenshots to a note.','image-converter']
  ].map(([name,count,info,id])=>[name,count+' mentions',info,'https://community.obsidian.md/plugins/'+id]);
  const shortcuts = [
    ['Morning briefing','Routine','Combine weather, calendar events and due reminders into one spoken or written summary.'],
    ['Action Button menu','Launcher','Use Choose from Menu to run different shortcuts from one button.'],
    ['Quick grocery list','Reminders','Ask for an item and add it to your shopping list.'],
    ['Directions home','Maps','Start directions to your home address from your current location.'],
    ['Share my ETA','Messages','Calculate travel time and preview a message with your arrival time.'],
    ['Add to last note','Capture','Append a quick thought to your most recent Apple Note.','add-to-last-note'],
    ['Bedtime routine','Routine','Turn on Sleep Focus, dim the display and set the next alarm.'],
    ['Set a Focus timer','Focus','Choose a Focus and an end time for a coding or reading session.','set-a-focus-timer'],
    ['Automatic Low Power Mode','Battery','Use a Battery Level automation to turn on Low Power Mode at a chosen threshold.'],
    ['Charging alert','Battery','Have your phone speak or display a notification when it reaches your target charge.'],
    ['Open a note','Notes','Jump straight to a journal, checklist or project note.','open-a-note'],
    ['Play music in the car','Music','Start a chosen playlist when CarPlay connects.'],
    ['Copy text from a photo','Photos','Select an image, extract its text and copy it to the clipboard.'],
    ['Turn photos into a PDF','Files','Select images, make a PDF and choose where to save it.'],
    ['Resize and convert images','Photos','Reduce large screenshots and convert them to JPEG before sharing.'],
    ['Save links to read later','Research','Collect links from a page for a later reading session.','save-links-on-page-to-read-later'],
    ['YouTube Search','Discovery','Enter a topic to find tutorial videos or creator references.','youtube-search'],
    ['Summarize with ChatGPT','Reading','Send selected text to ChatGPT for a summary. Check the selection before sharing it.','summarize-with-chatgpt'],
    ['Speak the time','Routine','Use a time automation to announce the time while getting ready for work.'],
    ['Lights out','Home','Run a Home scene when you plug in your phone at night.']
  ].map(([name,tag,info,slug])=>[name,tag,info,slug?'https://matthewcassinelli.com/shortcuts/'+slug+'/':'']);
  const lists = {
    ...window.officePicks?.lists,
    obsidian:['Obsidian','Top 10 Obsidian plugins','Ranked by mentions counted by the Reddit author. Ties follow the order in the original post.','Reddit discussion','https://www.reddit.com/r/ObsidianMD/comments/1im4cfn/musthave_plugins/',plugins],
    widgets:['iOS widgets','Top 20 iOS widgets','Everyday widgets inspired by iPhone users’ Home Screens. Ranked by editorial judgment, not device usage statistics.','Community setups','https://www.reddit.com/r/iphone/comments/1s7zoto/',widgets],
    shortcuts:['iOS Shortcuts','Top 20 iOS Shortcuts','Everyday shortcuts and automations inspired by community favourites. The order is editorial.','Community favourites','https://www.reddit.com/r/shortcuts/comments/1pugw9b/',shortcuts],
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
    if (!url) return make('strong',title,'tp-name');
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
  const {templates}=window.officePicks;
  const storage='ao.top-picks.v1';
  let saved=[];
  try {
    const allowed=['github.com','community.obsidian.md','apps.apple.com','support.apple.com','matthewcassinelli.com','huggingface.co','apps.microsoft.com','t.me'];
    saved=JSON.parse(localStorage.getItem(storage)||'[]').filter(row=>{
      if (!Array.isArray(row) || row.length!==4 || !row.every(x=>typeof x==='string')) return false;
      if (Object.values(window.officePicks.lists).some(list=>list[5].some(r=>r[0]===row[0] && r[3]===row[3]))) return true;
      if (!row[3]) return [...widgets,...shortcuts].some(item=>!item[3] && item[0]===row[0]);
      let u; try { u=new URL(row[3]); } catch { return false; }
      return u.protocol==='https:' && allowed.includes(u.hostname);
    });
  } catch {}
  let kind, rows=[], stamp='', seq=0, volatile=false;
  const groups = [
    ['Plugins',['obsidian','claude','codex']],
    ['iPhone',['widgets','shortcuts']],
    ['Apps',['ios','windows']],
    ['Automations',['iphone-automations','chatgpt-automations','claude-automations','openclaw-cron']],
    ['Bots',['telegram','crypto']],
    ['Developer feeds',['models','spaces','github']],
    ['Saved',['saved']]
  ];
  const tabs={};
  const aliases={automations:'iphone-automations',bots:'telegram',apps:'ios',plugins:'obsidian'};
  for (const [label,ids] of groups) {
    const tab=make('a',label);
    tab.href='#'+ids[0];
    $('tabs').append(tab);
    tabs[ids[0]]=tab;
  }
  function navigation() {
    $('sub').replaceChildren();
    for (const [,ids] of groups) {
      const active=ids.includes(kind);
      const tab=tabs[ids[0]];
      if (!active) { tab.removeAttribute('aria-current'); continue; }
      tab.setAttribute('aria-current','true');
      $('sub').hidden=ids.length===1;
      if(ids.length===1) continue;
      for(const id of ids) {
        const a=make('a',lists[id][0]);
        a.href='#'+id;
        if(id===kind) a.setAttribute('aria-current','page');
        $('sub').append(a);
      }
    }
  }
  function copyTemplate(parent,template) {
    const button=make('button','Copy template','ao-btn ao-btn--sm tp-copy-action');
    button.type='button';
    button.onclick=async()=>{
      try {
        await navigator.clipboard.writeText(template.text);
        button.textContent='Copied ✓';
        setTimeout(()=>{button.textContent='Copy template';},2000);
      } catch {
        let area=parent.querySelector('textarea');
        if(!area) {
          area=make('textarea','','ao-input');
          area.readOnly=true;
          area.setAttribute('aria-label','Template to copy');
          area.value=template.text;
          parent.append(area);
        }
        area.select();
      }
    };
    parent.append(button);
  }
  function render() {
    const term=$('filter').value.trim().toLowerCase();
    const root=$('items');
    root.replaceChildren();
    tabs.saved.textContent='Saved ('+saved.length+')';
    let count=0;
    rows.forEach((item,index)=>{
      const [name,tag,info,url]=item;
      const template=!url && templates.get(name);
      if (![...item.slice(0,3),template?.label || ''].join(' ').toLowerCase().includes(term)) return;
      count++;
      const row=make('article','','tp-row');
      const copy=make('div','','tp-copy');
      if (template && kind==='saved') copy.append(make('small',template.label));
      copy.append(link(name,url));
      if (info) copy.append(make('p',info));
      if(template) copyTemplate(copy,template);
      const matches=r=>url ? r[3]===url : !r[3] && r[0]===name;
      const active=saved.some(matches);
      const save=make('button',active?'Saved ✓':'Save','ao-btn ao-btn--sm');
      save.type='button';
      save.setAttribute('aria-label',(active?'Remove from saved: ':'Save: ')+name);
      save.setAttribute('aria-pressed',String(active));
      save.onclick=()=>{
        saved=active?saved.filter(r=>!matches(r)):[item,...saved];
        try {localStorage.setItem(storage,JSON.stringify(saved));volatile=false;} catch {volatile=true;}
        if(kind==='saved') rows=saved;
        render();
        const buttons=root.querySelectorAll('.tp-row > button');
        (buttons[Math.min(countAtClick,buttons.length-1)]||$('filter')).focus({preventScroll:true});
      };
      const countAtClick=count-1;
      row.append(make('span',String(index+1).padStart(2,'0'),'tp-num'),copy,make('span',tag,'tp-tag'),save);
      root.append(row);
    });
    if (!count) root.append(make('p',rows.length?'No matches. Try a different filter.':kind==='saved'?'Use Save beside a pick to keep it here.':'This list is unavailable. Open the source above or try again later.'));
    $('status').textContent=[count+' of '+rows.length,stamp].filter(Boolean).join(' · ');
    $('note').textContent=volatile?'Browser storage unavailable. Changes will not survive a reload.':kind==='crypto'?'Check Canadian availability with the provider and exchange. Automated trading can lose money. Never share seed phrases or enable withdrawals for a trading bot.':kind.endsWith('-automations') || kind==='openclaw-cron'?'These are suggested workflows. Saving or copying does not schedule a job.':kind==='widgets'?'Search the widget gallery for the app name. Available widgets depend on installed apps, iOS version and region.':kind==='shortcuts'?'Unlinked entries are ideas to build in Shortcuts. Linked examples may require additional apps or membership. Review permissions before adding them.':'';
  }
  async function show() {
    const requested=location.hash.slice(1);
    kind=Object.hasOwn(lists,requested)?requested:Object.hasOwn(aliases,requested)?aliases[requested]:'obsidian';
    const token=++seq;
    navigation();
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
