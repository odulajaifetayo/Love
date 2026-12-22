import React, { useEffect, useMemo, useState } from "react";
import {
  Activity, BookOpen, FileText, GraduationCap, LayoutDashboard, LogOut,
  Plus, Radio, ShieldCheck, Trophy, Users, UploadCloud, RefreshCw, Lock,
  Play, Square, Clock3, Search, BarChart3, CheckCircle2, AlertCircle
} from "lucide-react";
import { supabase, isConfigured } from "./supabase";

const initials = (s="U") => s.slice(0,1).toUpperCase();
const fmt = (d) => d ? new Date(d).toLocaleString() : "—";

function Notice({children, error=false}) {
  return children ? <div className={`notice ${error ? "error" : ""}`}>{error ? <AlertCircle size={17}/> : <CheckCircle2 size={17}/>}<span>{children}</span></div> : null;
}

function AuthScreen() {
  const [mode,setMode] = useState("signin");
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [error,setError] = useState(false);

  async function submit(e) {
    e.preventDefault(); setBusy(true); setMessage(""); setError(false);
    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setMessage("Account created. Check your email if email confirmation is enabled, then sign in. New accounts start with the Student role.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (e) { setError(true); setMessage(e.message); }
    finally { setBusy(false); }
  }

  return <main className="auth-wrap">
    <div className="auth-card">
      <div className="brand-mark"><GraduationCap size={25}/></div>
      <div className="eyebrow">CLOUD LEARNING PLATFORM</div>
      <h1>My Website</h1>
      <p className="muted">Practice, learn and compete together.</p>
      <div className="tabs"><button className={mode==="signin"?"active":""} onClick={()=>setMode("signin")}>Sign in</button><button className={mode==="signup"?"active":""} onClick={()=>setMode("signup")}>Create account</button></div>
      <form onSubmit={submit} className="stack">
        <label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="you@example.com"/></label>
        <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={8} placeholder="At least 8 characters"/></label>
        <button className="primary full" disabled={busy}>{busy ? "Please wait…" : mode==="signup" ? "Create account" : "Sign in"}</button>
      </form>
      <Notice error={error}>{message}</Notice>
      <p className="tiny muted">Accounts are private. New accounts receive student access; an administrator assigns teacher or admin roles.</p>
    </div>
  </main>;
}

function App() {
  const [session,setSession] = useState(null);
  const [profile,setProfile] = useState(null);
  const [page,setPage] = useState("overview");
  const [loading,setLoading] = useState(true);
  const [notice,setNotice] = useState("");
  const [error,setError] = useState(false);
  const [quizzes,setQuizzes] = useState([]);
  const [notes,setNotes] = useState([]);
  const [tournaments,setTournaments] = useState([]);
  const [participants,setParticipants] = useState([]);
  const [submissions,setSubmissions] = useState([]);
  const [search,setSearch] = useState("");

  const role = profile?.role || "student";
  const isAdmin = role === "admin";
  const isTeacher = role === "teacher" || isAdmin;

  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    supabase.auth.getSession().then(({data}) => { setSession(data.session); if (!data.session) setLoading(false); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session || !supabase) { setProfile(null); setLoading(false); return; }
    let alive = true;
    (async () => {
      const { data, error } = await supabase.from("profiles").select("*").eq("id", session.user.id).maybeSingle();
      if (!alive) return;
      if (error) { setNotice(error.message); setError(true); }
      setProfile(data); setLoading(false);
    })();
    return () => { alive = false; };
  }, [session]);

  async function refresh() {
    if (!supabase || !session) return;
    const [q,n,t,p,s] = await Promise.all([
      supabase.from("quizzes").select("id,title,description,subject,created_at,is_published").eq("is_published",true).order("created_at",{ascending:false}),
      supabase.from("notes").select("id,title,description,subject,file_path,file_name,created_at").order("created_at",{ascending:false}),
      supabase.from("tournaments").select("id,title,room_code,status,starts_at,created_at,host_id").order("created_at",{ascending:false}),
      supabase.from("tournament_participants").select("id,tournament_id,user_id,display_name,joined_at"),
      supabase.from("submissions").select("id,tournament_id,user_id,question_id,selected_option,is_correct,created_at")
    ]);
    if (q.error || n.error || t.error || p.error || s.error) {
      setError(true); setNotice([q.error,n.error,t.error,p.error,s.error].find(Boolean)?.message || "Could not load data.");
    } else {
      setQuizzes(q.data||[]); setNotes(n.data||[]); setTournaments(t.data||[]); setParticipants(p.data||[]); setSubmissions(s.data||[]);
      setNotice(""); setError(false);
    }
  }

  useEffect(() => { if (session && profile) refresh(); }, [session,profile]);

  useEffect(() => {
    if (!supabase || !session) return;
    const channel = supabase.channel("app-live-updates")
      .on("postgres_changes",{event:"*",schema:"public",table:"quizzes"},refresh)
      .on("postgres_changes",{event:"*",schema:"public",table:"notes"},refresh)
      .on("postgres_changes",{event:"*",schema:"public",table:"tournaments"},refresh)
      .on("postgres_changes",{event:"*",schema:"public",table:"tournament_participants"},refresh)
      .on("postgres_changes",{event:"*",schema:"public",table:"submissions"},refresh)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [session,profile]);

  async function signOut() { await supabase.auth.signOut(); setPage("overview"); }
  function flash(msg,err=false) { setNotice(msg); setError(err); }

  if (!isConfigured) return <main className="setup-screen"><div className="auth-card"><div className="brand-mark"><Lock/></div><h1>Connect your Supabase project</h1><p className="muted">Add your project URL and publishable/anon key to a local <code>.env</code> file. See README.md for the guided setup.</p><pre>VITE_SUPABASE_URL=…{"\n"}VITE_SUPABASE_ANON_KEY=…</pre></div></main>;
  if (loading) return <div className="loading">Loading your learning space…</div>;
  if (!session) return <AuthScreen/>;
  if (!profile) return <main className="setup-screen"><div className="auth-card"><h2>Profile not ready</h2><p className="muted">Your account profile may still be initializing. Refresh this page in a moment. If the issue continues, check the database setup SQL and profile policies.</p><button className="primary" onClick={()=>location.reload()}>Refresh</button></div></main>;

  const nav = [
    ["overview","Overview",LayoutDashboard],
    ["practice","Practice quizzes",BookOpen],
    ["library","Notes library",FileText],
    ...(isTeacher ? [["tournaments","Tournaments",Trophy],["teacher","Teacher dashboard",GraduationCap]] : []),
    ...(isAdmin ? [["admin","Administration",ShieldCheck]] : []),
    ["analytics","My analytics",BarChart3]
  ];

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="side-brand"><div className="brand-mark small"><GraduationCap size={20}/></div><div><b>My Website</b><small>Learning platform</small></div></div>
      <div className="profile-chip"><div className="avatar">{initials(profile.display_name || session.user.email)}</div><div className="profile-text"><b>{profile.display_name || session.user.email.split("@")[0]}</b><small>{role}</small></div></div>
      <nav>{nav.map(([id,label,Icon])=><button key={id} className={page===id?"selected":""} onClick={()=>setPage(id)}><Icon size={18}/>{label}</button>)}</nav>
      <div className="side-bottom"><div className="cloud-status"><span className="live-dot"></span> Cloud connected</div><button className="logout" onClick={signOut}><LogOut size={17}/> Sign out</button></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><div><div className="eyebrow">YOUR LEARNING SPACE</div><h2>{nav.find(x=>x[0]===page)?.[1] || "Dashboard"}</h2></div><button className="icon-button" onClick={refresh} title="Refresh"><RefreshCw size={18}/></button></header>
      <div className="content"><Notice error={error}>{notice}</Notice>
        {page==="overview" && <Overview profile={profile} quizzes={quizzes} notes={notes} tournaments={tournaments} participants={participants} setPage={setPage}/>}
        {page==="practice" && <Practice quizzes={quizzes} search={search} setSearch={setSearch} flash={flash}/>}
        {page==="library" && <Library notes={notes} isAdmin={isAdmin} flash={flash} refresh={refresh}/>}
        {page==="tournaments" && <Tournaments tournaments={tournaments} participants={participants} isTeacher={isTeacher} user={session.user} profile={profile} flash={flash} refresh={refresh} submissions={submissions}/>}
        {page==="teacher" && <TeacherDashboard tournaments={tournaments} participants={participants} submissions={submissions} quizzes={quizzes} user={session.user}/>}
        {page==="admin" && <Admin quizzes={quizzes} flash={flash} refresh={refresh}/>}
        {page==="analytics" && <Analytics submissions={submissions} tournaments={tournaments} user={session.user} quizzes={quizzes}/>}
      </div>
    </main>
  </div>;
}

function Overview({profile,quizzes,notes,tournaments,participants,setPage}) {
  const active=tournaments.filter(t=>t.status==="live").length;
  return <><div className="welcome-panel"><div><div className="eyebrow light">WELCOME BACK</div><h1>Learn something. Prove what you know.</h1><p>Practice at your pace or join a live classroom challenge.</p><button className="white-button" onClick={()=>setPage("practice")}>Explore quizzes <span>→</span></button></div><div className="welcome-art"><div className="orbit one"></div><div className="orbit two"></div><Trophy size={70}/></div></div>
    <div className="stats-grid"><Stat icon={BookOpen} label="Published quizzes" value={quizzes.length}/><Stat icon={FileText} label="Shared notes" value={notes.length}/><Stat icon={Radio} label="Live tournaments" value={active}/><Stat icon={Users} label="Tournament entries" value={participants.length}/></div>
    <div className="section-head"><div><h3>Quick access</h3><p className="muted">Everything is shared through the cloud.</p></div></div>
    <div className="quick-grid"><Quick icon={BookOpen} title="Practice quizzes" desc="Test your knowledge at your own pace." click={()=>setPage("practice")}/><Quick icon={FileText} title="Notes library" desc="Find shared class materials and PDFs." click={()=>setPage("library")}/><Quick icon={Trophy} title="Live tournaments" desc="Join a teacher-hosted competition." click={()=>setPage("tournaments")}/></div>
  </>;
}
function Stat({icon:Icon,label,value}) { return <div className="stat-card"><div className="stat-icon"><Icon size={19}/></div><div><b>{value}</b><small>{label}</small></div></div>; }
function Quick({icon:Icon,title,desc,click}) { return <button className="quick-card" onClick={click}><span className="quick-icon"><Icon size={21}/></span><b>{title}</b><p>{desc}</p><span className="arrow">Open →</span></button>; }

function Practice({quizzes,search,setSearch,flash}) {
  const [active,setActive]=useState(null);
  const [questions,setQuestions]=useState([]);
  const [index,setIndex]=useState(0);
  const [answers,setAnswers]=useState({});
  const [finished,setFinished]=useState(false);
  async function openQuiz(q) {
    const {data,error}=await supabase.rpc("get_practice_questions",{p_quiz_id:q.id});
    if(error){flash(error.message,true);return;}
    setQuestions(data||[]);setActive(q);setIndex(0);setAnswers({});setFinished(false);
  }
  async function finish() {
    const {data,error}=await supabase.rpc("submit_practice_attempt",{p_quiz_id:active.id,p_answers:answers});
    if(error) flash(error.message,true);
    else {setFinished(true);flash(`Practice completed: ${data.score} / ${data.total_questions}.`);}
  }
  if(active) return <div className="panel quiz-panel"><button className="text-button" onClick={()=>setActive(null)}>← Back to quizzes</button><div className="quiz-top"><span className="tag">PRACTICE</span><span className="muted">Question {index+1} of {questions.length}</span></div><div className="progress"><span style={{width:`${questions.length?(index+1)/questions.length*100:0}%`}}/></div><h2>{active.title}</h2>{finished?<div className="empty"><Trophy size={38}/><h3>Practice complete</h3><p>Your result has been saved to your analytics.</p></div>:questions.length===0?<p>No questions have been added to this quiz yet.</p>:<><h3 className="question-text">{questions[index].prompt}</h3><div className="answer-list">{(questions[index].options.choices||[]).map((choice,i)=><button key={i} className={`answer-choice ${answers[questions[index].id]===choice?"chosen":""}`} onClick={()=>setAnswers(a=>({...a,[questions[index].id]:choice}))}><span>{String.fromCharCode(65+i)}</span>{choice}</button>)}</div><div className="row-actions">{index>0&&<button className="secondary" onClick={()=>setIndex(i=>i-1)}>Previous</button>}{index<questions.length-1?<button className="primary" disabled={!answers[questions[index].id]} onClick={()=>setIndex(i=>i+1)}>Next question</button>:<button className="primary" disabled={Object.keys(answers).length!==questions.length} onClick={finish}>Submit answers</button>}</div></>}</div>;
  const filtered=quizzes.filter(q=>(q.title+" "+(q.subject||"")).toLowerCase().includes(search.toLowerCase()));
  return <><div className="toolbar"><div className="searchbox"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search quizzes or subjects"/></div><span className="muted">{filtered.length} quizzes</span></div><div className="cards-grid">{filtered.map(q=><div className="content-card" key={q.id}><div className="card-icon"><BookOpen/></div><span className="tag">{q.subject||"GENERAL"}</span><h3>{q.title}</h3><p>{q.description||"Practice this quiz and review your progress."}</p><button className="primary" onClick={()=>openQuiz(q)}>Start practice <Play size={15}/></button></div>)}</div>{!filtered.length&&<Empty title="No quizzes found" desc="Published quizzes will appear here for all students."/ >}</>;
}

function Library({notes,isAdmin,flash,refresh}) {
  const [title,setTitle]=useState(""); const [subject,setSubject]=useState(""); const [description,setDescription]=useState(""); const [file,setFile]=useState(null); const [busy,setBusy]=useState(false);
  async function upload(e) {
    e.preventDefault(); if(!file)return;
    setBusy(true);
    try {
      const safe=file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
      const path=`${Date.now()}-${safe}`;
      const {error:upErr}=await supabase.storage.from("learning-materials").upload(path,file,{upsert:false});
      if(upErr)throw upErr;
      const {error:dbErr}=await supabase.from("notes").insert({title,subject,description,file_path:path,file_name:file.name,uploaded_by:(await supabase.auth.getUser()).data.user.id});
      if(dbErr)throw dbErr;
      setTitle("");setSubject("");setDescription("");setFile(null);flash("Note uploaded to the shared cloud library.");refresh();
    } catch(e){flash(e.message,true);} finally{setBusy(false);}
  }
  async function openNote(note) {
    const {data,error}=await supabase.storage.from("learning-materials").createSignedUrl(note.file_path,300);
    if(error)flash(error.message,true);else window.open(data.signedUrl,"_blank","noopener,noreferrer");
  }
  return <><div className="section-head"><div><h3>Shared learning library</h3><p className="muted">Materials uploaded here are stored centrally in Supabase Storage.</p></div></div>
    {isAdmin&&<form className="panel upload-form" onSubmit={upload}><div className="panel-title"><UploadCloud/><div><b>Upload a note or PDF</b><small>Administrators only</small></div></div><div className="form-grid"><label>Title<input value={title} onChange={e=>setTitle(e.target.value)} required/></label><label>Subject / class<input value={subject} onChange={e=>setSubject(e.target.value)} placeholder="e.g. SS2 Chemistry"/></label><label className="span-2">Description<input value={description} onChange={e=>setDescription(e.target.value)}/></label><label className="span-2">Choose file<input type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg" onChange={e=>setFile(e.target.files?.[0]||null)} required/></label></div><button className="primary" disabled={busy}>{busy?"Uploading…":"Upload to cloud"}</button></form>}
    <div className="cards-grid">{notes.map(n=><div className="content-card" key={n.id}><div className="card-icon"><FileText/></div><span className="tag">{n.subject||"LEARNING MATERIAL"}</span><h3>{n.title}</h3><p>{n.description||n.file_name}</p><button className="secondary" onClick={()=>openNote(n)}>Open material ↗</button></div>)}</div>{!notes.length&&<Empty title="The library is empty" desc="Administrator-uploaded notes will appear here."/ >}</>;
}

function Tournaments({tournaments,participants,isTeacher,user,profile,flash,refresh,submissions}) {
  const [title,setTitle]=useState("");const [code,setCode]=useState("");const [selected,setSelected]=useState(null);const [displayName,setDisplayName]=useState(profile.display_name||"");const [busy,setBusy]=useState(false);
  const myEntries=participants.filter(p=>p.user_id===user.id);
  async function create(e) {
    e.preventDefault();setBusy(true);
    try {
      const {data,error}=await supabase.rpc("create_teacher_tournament",{p_title:title});
      if(error)throw error;
      setTitle("");flash(`Tournament created. Room code: ${data.room_code}`);refresh();
    } catch(e){flash(e.message,true);}finally{setBusy(false);}
  }
  async function join(e) {
    e.preventDefault();setBusy(true);
    try {
      const {data,error}=await supabase.rpc("join_tournament",{p_room_code:code.trim(),p_display_name:displayName.trim()||"Student"});
      if(error)throw error;
      setSelected(data.tournament_id);flash("You joined the tournament.");refresh();
    }catch(e){flash(e.message,true);}finally{setBusy(false);}
  }
  async function control(id,action) {
    const {error}=await supabase.rpc("control_tournament",{p_tournament_id:id,p_action:action});
    if(error)flash(error.message,true);else{flash(`Tournament ${action}.`);refresh();}
  }
  const active=tournaments.find(t=>t.id===selected)||tournaments.find(t=>myEntries.some(p=>p.tournament_id===t.id));
  return <><div className="split-grid">
    <div className="panel"><div className="panel-title"><Radio/><div><b>Join a tournament</b><small>Enter the four-digit room code from your teacher.</small></div></div><form className="stack" onSubmit={join}><label>Your display name<input value={displayName} onChange={e=>setDisplayName(e.target.value)} required/></label><label>Four-digit room code<input value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,"").slice(0,4))} inputMode="numeric" pattern="[0-9]{4}" placeholder="1234" required/></label><button className="primary" disabled={busy||code.length!==4}>Join room</button></form></div>
    {isTeacher&&<div className="panel"><div className="panel-title"><Trophy/><div><b>Host a tournament</b><small>Teacher accounts only. Students cannot create rooms.</small></div></div><form className="stack" onSubmit={create}><label>Tournament title<input value={title} onChange={e=>setTitle(e.target.value)} required placeholder="e.g. Friday Science Challenge"/></label><button className="primary" disabled={busy||!title.trim()}><Plus size={16}/> Create tournament</button></form></div>}
  </div>
  {active&&<TournamentRoom tournament={active} isTeacher={isTeacher} user={user} flash={flash} refresh={refresh} participants={participants} submissions={submissions} control={control}/>}
  <div className="section-head"><div><h3>Available tournaments</h3><p className="muted">Live room status updates automatically.</p></div></div>
  <div className="table-wrap"><table><thead><tr><th>Tournament</th><th>Room</th><th>Status</th><th>Players</th><th>Action</th></tr></thead><tbody>{tournaments.map(t=><tr key={t.id}><td><b>{t.title}</b><small>{fmt(t.created_at)}</small></td><td><code>{t.room_code}</code></td><td><span className={`status ${t.status}`}>{t.status}</span></td><td>{participants.filter(p=>p.tournament_id===t.id).length}</td><td><button className="text-button" onClick={()=>setSelected(t.id)}>View room</button>{isTeacher&&t.host_id===user.id&&t.status!=="ended"&&<button className="text-button" onClick={()=>control(t.id,t.status==="live"?"pause":"start")}>{t.status==="live"?"Pause":"Start"}</button>}</td></tr>)}</tbody></table></div>
  {!tournaments.length&&<Empty title="No tournaments yet" desc="Teacher-hosted tournaments will appear here."/ >}</>;
}

function TournamentRoom({tournament,isTeacher,user,flash,refresh,participants,submissions,control}) {
  const [questions,setQuestions]=useState([]);const [current,setCurrent]=useState(0);const [choice,setChoice]=useState("");const [busy,setBusy]=useState(false);
  useEffect(()=>{(async()=>{const {data,error}=await supabase.rpc("get_tournament_questions",{p_tournament_id:tournament.id});if(!error)setQuestions(data||[]);})();},[tournament.id]);
  const myParticipant=participants.find(p=>p.tournament_id===tournament.id&&p.user_id===user.id);
  const currentQuestion=questions[current];
  async function submit() {
    if(!currentQuestion||!choice)return;setBusy(true);
    const {error}=await supabase.rpc("submit_tournament_answer",{p_tournament_id:tournament.id,p_question_id:currentQuestion.id,p_selected_option:choice});
    if(error)flash(error.message,true);else{flash("Answer submitted.");setChoice("");refresh();}
    setBusy(false);
  }
  return <div className="panel room-panel"><div className="room-head"><div><span className="tag">ROOM {tournament.room_code}</span><h3>{tournament.title}</h3><p className="muted">{tournament.status.toUpperCase()} · {participants.filter(p=>p.tournament_id===tournament.id).length} participants</p></div><div className="room-controls">{isTeacher&&tournament.host_id===user.id&&<><button className="secondary" onClick={()=>control(tournament.id,tournament.status==="live"?"pause":"start")}>{tournament.status==="live"?"Pause":"Start"}</button><button className="danger" onClick={()=>control(tournament.id,"end")}><Square size={15}/> End</button></>}</div></div>
    {myParticipant&&tournament.status==="live"&&currentQuestion&&<div className="question-live"><div className="eyebrow">LIVE QUESTION {current+1} / {questions.length}</div><h3>{currentQuestion.prompt}</h3><div className="answer-list">{(currentQuestion.options.choices||[]).map((c,i)=><button key={i} className={`answer-choice ${choice===c?"chosen":""}`} onClick={()=>setChoice(c)}><span>{String.fromCharCode(65+i)}</span>{c}</button>)}</div><button className="primary" disabled={!choice||busy} onClick={submit}>Submit answer</button><div className="row-actions"><button className="secondary" disabled={current===0} onClick={()=>setCurrent(x=>x-1)}>Previous</button><button className="secondary" disabled={current>=questions.length-1} onClick={()=>setCurrent(x=>x+1)}>Next question</button></div></div>}
    {!myParticipant&&<p className="muted">Join this room using its code to participate.</p>}
    {myParticipant&&tournament.status==="waiting"&&<p className="muted">You are in the room. Waiting for the teacher to start.</p>}
    {tournament.status==="ended"&&<p className="muted">This tournament has ended. Your results are available in My analytics.</p>}
    {isTeacher&&tournament.host_id===user.id&&<HostQuestionForm tournament={tournament} flash={flash} refresh={refresh}/>}
    <TournamentLeaderboard tournament={tournament} participants={participants} submissions={submissions}/>
    {isTeacher&&tournament.host_id===user.id&&<div className="teacher-tools"><p><b>Teacher controls</b></p><p className="muted">Add all questions before starting. Students see question text and choices, while correct answers remain on the server.</p></div>}
  </div>;
}


function HostQuestionForm({tournament,flash,refresh}) {
  const [prompt,setPrompt]=useState(""); const [choices,setChoices]=useState(["","","",""]); const [correct,setCorrect]=useState(0); const [busy,setBusy]=useState(false);
  async function add(e) {
    e.preventDefault(); setBusy(true);
    const {data:existing,error:readError}=await supabase.from("tournament_questions").select("position").eq("tournament_id",tournament.id).order("position",{ascending:false}).limit(1);
    if(readError){flash(readError.message,true);setBusy(false);return;}
    const position=(existing?.[0]?.position ?? -1)+1;
    const {error}=await supabase.from("tournament_questions").insert({tournament_id:tournament.id,prompt,options:{choices,correct:choices[correct]},position});
    if(error)flash(error.message,true);else{setPrompt("");setChoices(["","","",""]);setCorrect(0);flash("Tournament question added.");refresh();}
    setBusy(false);
  }
  return <form className="teacher-tools" onSubmit={add}><p><b>Add tournament question</b></p><label>Question<input value={prompt} onChange={e=>setPrompt(e.target.value)} required/></label><div className="form-grid">{choices.map((c,i)=><label key={i}>Option {String.fromCharCode(65+i)}<input value={c} onChange={e=>setChoices(v=>v.map((x,j)=>j===i?e.target.value:x))} required/></label>)}</div><label>Correct answer<select value={correct} onChange={e=>setCorrect(Number(e.target.value))}>{choices.map((_,i)=><option key={i} value={i}>Option {String.fromCharCode(65+i)}</option>)}</select></label><button className="primary" disabled={busy||tournament.status!=="waiting"}><Plus size={15}/> Add question</button></form>;
}
function TournamentLeaderboard({tournament,participants,submissions}) {
  const rows=participants.filter(p=>p.tournament_id===tournament.id).map(p=>{
    const mine=submissions.filter(s=>s.tournament_id===tournament.id&&s.user_id===p.user_id);
    return {name:p.display_name,score:mine.filter(s=>s.is_correct).length,answered:mine.length};
  }).sort((a,b)=>b.score-a.score||b.answered-a.answered);
  return <div className="teacher-tools"><p><b>Live leaderboard</b></p>{rows.length?rows.map((r,i)=><div className="list-row" key={`${r.name}-${i}`}><div><b>#{i+1} {r.name}</b><small>{r.answered} answers submitted</small></div><strong>{r.score} pts</strong></div>):<p className="muted">The leaderboard will appear when students join and submit answers.</p>}</div>;
}

function TeacherDashboard({tournaments,participants,submissions,quizzes,user}) {
  const mine=tournaments.filter(t=>t.host_id===user.id);
  return <><div className="stats-grid"><Stat icon={Trophy} label="Tournaments hosted" value={mine.length}/><Stat icon={Users} label="Participants" value={participants.filter(p=>mine.some(t=>t.id===p.tournament_id)).length}/><Stat icon={Activity} label="Answers submitted" value={submissions.filter(s=>mine.some(t=>t.id===s.tournament_id)).length}/><Stat icon={BookOpen} label="Published practice quizzes" value={quizzes.length}/></div><div className="panel"><h3>Your tournaments</h3>{mine.length?mine.map(t=><div className="list-row" key={t.id}><div><b>{t.title}</b><small>Room {t.room_code} · {t.status}</small></div><span>{participants.filter(p=>p.tournament_id===t.id).length} students</span></div>):<Empty title="No hosted tournaments" desc="Create a tournament from the Tournaments page."/ >}</div></>;
}

function Admin({quizzes,flash,refresh}) {
  const [title,setTitle]=useState("");const [subject,setSubject]=useState("");const [description,setDescription]=useState("");const [questions,setQuestions]=useState([{prompt:"",choices:["","","",""],correct:0}]);const [busy,setBusy]=useState(false);
  function updateQuestion(i,key,value){setQuestions(q=>q.map((x,j)=>j===i?{...x,[key]:value}:x));}
  function updateChoice(i,j,value){setQuestions(q=>q.map((x,k)=>k===i?{...x,choices:x.choices.map((c,n)=>n===j?value:c)}:x));}
  async function createQuiz(e) {
    e.preventDefault();setBusy(true);
    try {
      const {data,error}=await supabase.rpc("admin_create_quiz",{p_title:title,p_subject:subject,p_description:description,p_questions:questions.map(q=>({prompt:q.prompt,choices:q.choices,correct:q.choices[Number(q.correct)]}))});
      if(error)throw error;
      setTitle("");setSubject("");setDescription("");setQuestions([{prompt:"",choices:["","","",""],correct:0}]);flash("Quiz published and available to all users.");refresh();
    }catch(e){flash(e.message,true);}finally{setBusy(false);}
  }
  async function deleteQuiz(id){if(!confirm("Delete this quiz and its questions?"))return;const {error}=await supabase.from("quizzes").delete().eq("id",id);if(error)flash(error.message,true);else{flash("Quiz deleted.");refresh();}}
  return <><div className="panel"><div className="panel-title"><ShieldCheck/><div><b>Administrator control centre</b><small>Only administrators can create or delete shared quizzes.</small></div></div><form className="stack" onSubmit={createQuiz}><div className="form-grid"><label>Quiz title<input value={title} onChange={e=>setTitle(e.target.value)} required/></label><label>Subject<input value={subject} onChange={e=>setSubject(e.target.value)} required/></label><label className="span-2">Description<input value={description} onChange={e=>setDescription(e.target.value)}/></label></div><div className="section-head"><h3>Questions</h3><button type="button" className="secondary" onClick={()=>setQuestions(q=>[...q,{prompt:"",choices:["","","",""],correct:0}])}><Plus size={15}/> Add question</button></div>{questions.map((q,i)=><div className="question-editor" key={i}><div className="editor-head"><b>Question {i+1}</b>{questions.length>1&&<button type="button" className="text-button" onClick={()=>setQuestions(qs=>qs.filter((_,j)=>j!==i))}>Remove</button>}</div><label>Question text<input value={q.prompt} onChange={e=>updateQuestion(i,"prompt",e.target.value)} required/></label><div className="form-grid">{q.choices.map((c,j)=><label key={j}>Option {String.fromCharCode(65+j)}<input value={c} onChange={e=>updateChoice(i,j,e.target.value)} required/></label>)}</div><label>Correct answer<select value={q.correct} onChange={e=>updateQuestion(i,"correct",e.target.value)}>{q.choices.map((c,j)=><option value={j} key={j}>Option {String.fromCharCode(65+j)}</option>)}</select></label></div>)}<button className="primary" disabled={busy}>{busy?"Publishing…":"Publish quiz to everyone"}</button></form></div><div className="panel"><h3>Published quizzes</h3>{quizzes.map(q=><div className="list-row" key={q.id}><div><b>{q.title}</b><small>{q.subject}</small></div><button className="danger-outline" onClick={()=>deleteQuiz(q.id)}>Delete</button></div>)}</div></>;
}

function Analytics({submissions,tournaments,user,quizzes}) {
  const mine=submissions.filter(s=>s.user_id===user.id);const correct=mine.filter(s=>s.is_correct).length;const pct=mine.length?Math.round(correct/mine.length*100):0;
  return <><div className="stats-grid"><Stat icon={Activity} label="Answers submitted" value={mine.length}/><Stat icon={CheckCircle2} label="Correct answers" value={correct}/><Stat icon={Trophy} label="Accuracy" value={`${pct}%`}/><Stat icon={BookOpen} label="Available quizzes" value={quizzes.length}/></div><div className="panel"><h3>Competition history</h3>{tournaments.filter(t=>mine.some(s=>s.tournament_id===t.id)).map(t=><div className="list-row" key={t.id}><div><b>{t.title}</b><small>{t.status}</small></div><span>{mine.filter(s=>s.tournament_id===t.id&&s.is_correct).length} correct / {mine.filter(s=>s.tournament_id===t.id).length} answered</span></div>)}{!mine.length&&<Empty title="No activity yet" desc="Complete practice quizzes and join tournaments to build your analytics."/ >}</div></>;
}
function Empty({title,desc}) {return <div className="empty"><BookOpen size={30}/><h3>{title}</h3><p>{desc}</p></div>;}

export default App;
