import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, ScrollView, StatusBar, StyleSheet, Text, TextInput, Pressable, View } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from './src/lib/supabase';
import { normalizeSudanPhone } from './src/lib/phone';

type Role = 'owner' | 'driver';
type Profile = { id:string; full_name:string; phone:string; role:Role; city:string|null; bio:string|null; experience_years:number; vehicle_types:string[]; wallet_balance:number };
type Offer = { id:string; owner_id:string; vehicle_type:string; make_model:string; model_year:number|null; city:string; work_type:'daily'|'monthly'|'flexible'; target_amount:number|null; fuel_terms:string|null; maintenance_terms:string|null; conditions:string|null; is_active:boolean; created_at:string };
type Applicant = { application_id:string; driver_id:string; full_name:string; city:string|null; bio:string|null; experience_years:number; vehicle_types:string[]; message:string|null; application_status:string };
type Recommendation = { id:string; label?:string; score:number; reasons:string[]; caution?:string };

const VEHICLES=['بوكس / دبل كابينة','دفار','لوري','شاحنة','تريلا','قلاب','تانكر','بوكلن','باص / هايس','ركشة','أخرى'];
const C={ink:'#172B27',green:'#087E65',pale:'#E8F4EF',bg:'#F5F7F6',muted:'#667875',line:'#DCE6E2',white:'#FFFFFF',gold:'#A96919'};
function Field({label,value,onChangeText,placeholder,multiline=false,keyboardType}:{label:string;value:string;onChangeText:(v:string)=>void;placeholder?:string;multiline?:boolean;keyboardType?:'default'|'numeric'|'phone-pad'}) {
 return <View style={{marginBottom:11}}><Text style={s.label}>{label}</Text><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#9AA8A3" keyboardType={keyboardType} multiline={multiline} textAlign="right" style={[s.input,multiline&&{minHeight:76,textAlignVertical:'top'}]}/></View>;
}
function Btn({title,onPress,secondary=false,disabled=false}:{title:string;onPress:()=>void;secondary?:boolean;disabled?:boolean}) {
 return <Pressable onPress={onPress} disabled={disabled} style={[s.btn,secondary&&s.btnSecondary,disabled&&{opacity:.5}]}><Text style={[s.btnText,secondary&&{color:C.ink}]}>{title}</Text></Pressable>;
}
function Chip({title,active,onPress}:{title:string;active:boolean;onPress:()=>void}) {
 return <Pressable onPress={onPress} style={[s.chip,active&&{backgroundColor:C.pale,borderColor:C.green}]}><Text style={{color:active?C.green:C.muted,fontWeight:'700',fontSize:12}}>{title}</Text></Pressable>;
}
export default function App(){
 const [user,setUser]=useState<Profile|null>(null),[loading,setLoading]=useState(false),[msg,setMsg]=useState('');
 const [authMode,setAuthMode]=useState<'signin'|'signup'>('signin'),[otpStep,setOtpStep]=useState(false),[otp,setOtp]=useState(''),[pendingPhone,setPendingPhone]=useState(''),[name,setName]=useState(''),[phone,setPhone]=useState(''),[password,setPassword]=useState(''),[role,setRole]=useState<Role>('owner');
 const [city,setCity]=useState(''),[bio,setBio]=useState(''),[years,setYears]=useState('0'),[vehicles,setVehicles]=useState<string[]>([]);
 const [offers,setOffers]=useState<Offer[]>([]),[myOffers,setMyOffers]=useState<Offer[]>([]),[applicants,setApplicants]=useState<Record<string,Applicant[]>>({});
 const [matches,setMatches]=useState<any[]>([]),[matchContacts,setMatchContacts]=useState<Record<string,any>>({}),[tab,setTab]=useState<'discover'|'my'|'create'|'profile'|'ai'>('discover');
 const [model,setModel]=useState(''),[modelYear,setModelYear]=useState(''),[offerType,setOfferType]=useState(VEHICLES[0]),[workType,setWorkType]=useState<'daily'|'monthly'|'flexible'>('daily'),[amount,setAmount]=useState(''),[fuel,setFuel]=useState(''),[maintenance,setMaintenance]=useState(''),[conditions,setConditions]=useState('');
 const [recommendations,setRecommendations]=useState<Recommendation[]>([]),[aiBusy,setAiBusy]=useState(false),[applicationMessage,setApplicationMessage]=useState('');

 async function hydrate(u:User){
  if(!supabase)return;
  const {data,error}=await supabase.from('profiles').select('*').eq('id',u.id).single();
  if(error){setMsg(error.message);return;}
  const p:Profile={id:u.id,full_name:data.full_name,phone:data.phone,role:data.role,city:data.city,bio:data.bio,experience_years:data.experience_years??0,vehicle_types:data.vehicle_types??[],wallet_balance:data.wallet_balance??0};
  setUser(p); await loadData(p);
 }
 async function loadData(p:Profile){
  if(!supabase)return;
  if(p.role==='owner'){
   const {data}=await supabase.from('vehicle_offers').select('*').eq('owner_id',p.id).order('created_at',{ascending:false});
   const own=(data??[]) as Offer[];setMyOffers(own);
   const all=await Promise.all(own.map(async o=>{const r=await supabase!.rpc('get_offer_applicants',{p_offer_id:o.id});return [o.id,(r.data??[]) as Applicant[]] as const;}));
   setApplicants(Object.fromEntries(all));
  }else{
   const {data}=await supabase.from('vehicle_offers').select('*').eq('is_active',true).order('created_at',{ascending:false});
   setOffers((data??[]) as Offer[]);
  }
  const {data:ms}=await supabase.from('matches').select('*').or(`owner_id.eq.${p.id},driver_id.eq.${p.id}`).order('created_at',{ascending:false});
  setMatches(ms??[]);
  const contactRows=await Promise.all((ms??[]).map(async (m:any)=>{const r=await supabase!.rpc('get_match_contact',{p_match_id:m.id});const row=Array.isArray(r.data)?r.data[0]:r.data;return row?[m.id,row]:null;}));setMatchContacts(Object.fromEntries(contactRows.filter(Boolean) as any[]));
 }
 useEffect(()=>{if(!supabase)return;supabase.auth.getSession().then(({data})=>{if(data.session)void hydrate(data.session.user)});const {data}=supabase.auth.onAuthStateChange((_e,session)=>{if(session)setTimeout(()=>void hydrate(session.user),0);else setUser(null)});return()=>data.subscription.unsubscribe();},[]);
 async function auth(){
  if(!supabase){setMsg('إعدادات Supabase غير مربوطة بعد.');return;}if(password.length<8){setMsg('كلمة المرور يجب ألا تقل عن 8 أحرف.');return;}setLoading(true);setMsg('');
  try{
   const n=normalizeSudanPhone(phone);
   if(authMode==='signin'){const {data,error}=await supabase.auth.signInWithPassword({phone:n,password});if(error)throw error;if(data.user)await hydrate(data.user);}
   else{
    if(!name.trim()||!city.trim())throw new Error('أدخل الاسم والمدينة.');
    if(role==='driver'&&!vehicles.length)throw new Error('حدد أنواع السيارات التي تجيد قيادتها.');
    const {data,error}=await supabase.auth.signUp({phone:n,password,options:{data:{full_name:name.trim(),role,city:city.trim(),bio:bio.trim(),experience_years:Number(years)||0,vehicle_types:role==='driver'?vehicles:[]}}});
    if(error)throw error;
    if(data.session&&data.user)await hydrate(data.user);else {setPendingPhone(n);setOtpStep(true);setMsg('أدخل رمز SMS الذي وصلك لإكمال إنشاء الحساب.');}
   }
  }catch(e){setMsg(e instanceof Error?e.message:'تعذر تنفيذ العملية.');}finally{setLoading(false);}
 }
 async function verifyPhone(){if(!supabase)return;if(otp.trim().length<4){setMsg('أدخل رمز التحقق الصحيح.');return;}setLoading(true);try{const {data,error}=await supabase.auth.verifyOtp({phone:pendingPhone,token:otp.trim(),type:'sms'});if(error)throw error;if(data.user){setOtpStep(false);await hydrate(data.user);setMsg('تم تأكيد رقمك وإنشاء الحساب.');}}catch(e){setMsg(e instanceof Error?e.message:'تعذر تأكيد رقم الهاتف.');}finally{setLoading(false);}}
 async function refresh(){if(user)await loadData(user);}
 async function createOffer(){
  if(!user||user.role!=='owner'||!supabase)return;
  if(!model.trim()||!user.city?.trim()) {setMsg('أدخل نوع السيارة/الموديل، وتأكد من تسجيل المدينة في ملفك.');return;}
  setLoading(true);try{
   const {error}=await supabase.from('vehicle_offers').insert({owner_id:user.id,vehicle_type:offerType,make_model:model.trim(),model_year:modelYear?Number(modelYear):null,city:user.city??city,work_type:workType,target_amount:amount?Number(amount):null,fuel_terms:fuel.trim()||null,maintenance_terms:maintenance.trim()||null,conditions:conditions.trim()||null});
   if(error)throw error;setModel('');setModelYear('');setAmount('');setFuel('');setMaintenance('');setConditions('');setMsg('تم نشر عرض السيارة.');setTab('my');await refresh();
  }catch(e){setMsg(e instanceof Error?e.message:'تعذر نشر العرض.');}finally{setLoading(false);}
 }
 async function apply(offerId:string){
  if(!user||user.role!=='driver'||!supabase)return;
  setLoading(true);try{const {error}=await supabase.from('driver_applications').insert({offer_id:offerId,driver_id:user.id,message:applicationMessage.trim()||null});if(error)throw error;setMsg('تم إرسال طلبك للمالك.');setApplicationMessage('');}
  catch(e){setMsg(e instanceof Error?e.message:'تعذر إرسال الطلب.');}finally{setLoading(false);}
 }
 async function accept(applicationId:string){
  if(!supabase)return;
  Alert.alert('تأكيد الربط','سيتم خصم 1000 من رصيدك و1000 من رصيد السائق. هل توافق؟',[{text:'رجوع',style:'cancel'},{text:'تأكيد الربط',onPress:async()=>{setLoading(true);try{const {error}=await supabase!.rpc('accept_driver_application',{p_application_id:applicationId});if(error)throw error;setMsg('تم الربط وخصم العمولة من رصيد الطرفين.');if(user)await hydrate((await supabase!.auth.getUser()).data.user!);}catch(e){setMsg(e instanceof Error?e.message:'تعذر إكمال الربط.');}finally{setLoading(false);}}}]);
 }
 async function askGemini(){
  if(!supabase||!user)return;setAiBusy(true);setRecommendations([]);setMsg('');
  try{
   let candidates:any[]=[];
   if(user.role==='owner'){
    const {data,error}=await supabase.rpc('list_driver_candidates');if(error)throw error;candidates=data??[];
   }else candidates=offers;
   const {data,error}=await supabase.functions.invoke('tawreeda-match',{body:{role:user.role,profile:{city:user.city,bio:user.bio,experience_years:user.experience_years,vehicle_types:user.vehicle_types},offers:user.role==='driver'?candidates:[],drivers:user.role==='owner'?candidates:[]}});
   if(error)throw error;setRecommendations(data?.recommendations??[]);setTab('ai');
  }catch(e){setMsg(e instanceof Error?e.message:'تعذر الحصول على اقتراحات جيميني.');}finally{setAiBusy(false);}
 }
 async function signOut(){await supabase?.auth.signOut();setUser(null);setOffers([]);setMyOffers([]);setMatches([]);}
 if(!user)return <View style={s.screen}><StatusBar barStyle="dark-content"/><ScrollView contentContainerStyle={s.auth}><Image source={require("./1797025101930.jpg")} style={s.authLogo} resizeMode="contain"/><Text style={s.sub}>سائق أمين لسيارتك.. وفرصة مناسبة لسواقتك</Text><View style={s.panel}>
  {otpStep?<><Text style={s.heading}>تأكيد رقم الهاتف</Text><Text style={s.body}>أدخل رمز SMS المرسل إلى {pendingPhone}</Text><Field label="رمز التحقق" value={otp} onChangeText={setOtp} keyboardType="numeric"/><Btn title="تأكيد الرقم" onPress={verifyPhone} disabled={loading}/></>:<>
  <View style={{flexDirection:'row',gap:8}}><Chip title="دخول" active={authMode==='signin'} onPress={()=>setAuthMode('signin')}/><Chip title="حساب جديد" active={authMode==='signup'} onPress={()=>setAuthMode('signup')}/></View>
  {authMode==='signup'&&<><Field label="الاسم الكامل" value={name} onChangeText={setName}/><Text style={s.label}>نوع الحساب</Text><View style={s.wrap}><Chip title="مالك سيارة" active={role==='owner'} onPress={()=>setRole('owner')}/><Chip title="سائق" active={role==='driver'} onPress={()=>setRole('driver')}/></View><Field label="المدينة" value={city} onChangeText={setCity} placeholder="مثلاً بورتسودان"/>{role==='driver'&&<><Field label="سنوات الخبرة" value={years} onChangeText={setYears} keyboardType="numeric"/><Field label="نبذة عن خبرتك" value={bio} onChangeText={setBio} multiline/><Text style={s.label}>السيارات التي تجيد قيادتها</Text><View style={s.wrap}>{VEHICLES.map(v=><Chip key={v} title={v} active={vehicles.includes(v)} onPress={()=>setVehicles(old=>old.includes(v)?old.filter(x=>x!==v):[...old,v])}/>)}</View></>}</>}
  <Field label="رقم الهاتف" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="0912345678"/><Field label="كلمة المرور" value={password} onChangeText={setPassword}/><Btn title={loading?'جارٍ التنفيذ...':authMode==='signin'?'تسجيل الدخول':'إنشاء الحساب'} onPress={auth} disabled={loading||!isSupabaseConfigured}/></>}
  </View>{msg?<Text style={s.message}>{msg}</Text>:null}<Text style={s.foot}>توريدة • ربط ملاك السيارات بالسائقين</Text><Pressable onPress={() => void Linking.openURL("https://mis3pco.github.io/mus3b-co/")}><Text style={s.foot}>develop by Mus3p co</Text></Pressable></ScrollView></View>;
 return <View style={s.screen}><StatusBar barStyle="dark-content"/><View style={s.header}><View><Image source={require("./1797025101930.jpg")} style={s.logoSmallImage} resizeMode="contain"/><Text style={s.sub}>مرحباً {user.full_name}</Text></View><Text style={s.wallet}>رصيدك {user.wallet_balance} ج</Text></View>
 {msg?<Pressable onPress={()=>setMsg('')}><Text style={s.message}>{msg}</Text></Pressable>:null}
 <ScrollView contentContainerStyle={s.content}>
 {tab==='profile'?<View style={s.panel}><Text style={s.heading}>حسابي</Text><Text style={s.body}>{user.full_name} • {user.city}</Text><Text style={s.body}>{user.role==='owner'?'مالك سيارة':'سائق'}</Text>{user.role==='driver'&&<Text style={s.body}>الخبرة: {user.experience_years} سنة • {user.vehicle_types.join('، ')}</Text>}<Btn title="تسجيل الخروج" onPress={signOut} secondary/></View>
 :tab==='create'&&user.role==='owner'?<View style={s.panel}><Text style={s.heading}>إضافة سيارة</Text><Field label="نوع السيارة" value={offerType} onChangeText={setOfferType}/><View style={s.wrap}>{VEHICLES.map(v=><Chip key={v} title={v} active={offerType===v} onPress={()=>setOfferType(v)}/>)}</View><Field label="الماركة والموديل" value={model} onChangeText={setModel} placeholder="مثلاً بوكس هايس"/><Field label="سنة الموديل" value={modelYear} onChangeText={setModelYear} keyboardType="numeric"/><Text style={s.label}>نوع العمل</Text><View style={s.wrap}><Chip title="يومي" active={workType==='daily'} onPress={()=>setWorkType('daily')}/><Chip title="شهري" active={workType==='monthly'} onPress={()=>setWorkType('monthly')}/><Chip title="مرن" active={workType==='flexible'} onPress={()=>setWorkType('flexible')}/></View><Field label="الإيراد المستهدف (اختياري – اتفاق خاص)" value={amount} onChangeText={setAmount} keyboardType="numeric"/><Field label="الوقود على من؟" value={fuel} onChangeText={setFuel}/><Field label="الصيانة" value={maintenance} onChangeText={setMaintenance}/><Field label="شروط أخرى" value={conditions} onChangeText={setConditions} multiline/><Btn title="نشر عرض السيارة" onPress={createOffer} disabled={loading}/><Text style={s.note}>الإيراد والوقود والصيانة اتفاق خاص بينك وبين السائق، وليست شروطاً تفرضها توريدة.</Text></View>
 :tab==='ai'?<View style={s.panel}><Text style={s.heading}>اقتراحات جيميني</Text><Text style={s.note}>اقتراحات ذكية مبنية على المدينة والخبرة ونوع السيارة والتوافق. القرار دائماً بيدك.</Text>{recommendations.length===0?<Text style={s.body}>لا توجد اقتراحات حالياً. جرّب تحديث الاقتراحات.</Text>:recommendations.map((r,i)=><View key={r.id} style={s.card}><Text style={s.title}>{r.label??('ترشيح '+(i+1))} • توافق {r.score}%</Text>{r.reasons?.map((x,j)=><Text key={j} style={s.body}>• {x}</Text>)}{r.caution?<Text style={s.note}>تنبيه: {r.caution}</Text>:null}</View>)}</View>
 :user.role==='owner'?<><View style={s.section}><Text style={s.heading}>{tab==='my'?'سياراتي':'إدارة عروضك'}</Text><Btn title="اقتراح سائقين بواسطة جيميني" onPress={askGemini} secondary disabled={aiBusy}/></View>{myOffers.map(o=><View key={o.id} style={s.card}><Text style={s.title}>{o.make_model} {o.model_year??''}</Text><Text style={s.body}>{o.vehicle_type} • {o.city} • {o.work_type==='daily'?'يومي':o.work_type==='monthly'?'شهري':'مرن'}</Text><Text style={s.note}>الإيراد: {o.target_amount??'بالاتفاق'} • الوقود: {o.fuel_terms??'غير محدد'} • الصيانة: {o.maintenance_terms??'غير محددة'}</Text><Text style={s.label}>طلبات السائقين ({applicants[o.id]?.length??0})</Text>{(applicants[o.id]??[]).map(a=><View key={a.application_id} style={s.applicant}><Text style={s.title}>{a.full_name}</Text><Text style={s.body}>{a.city??'المدينة غير محددة'} • خبرة {a.experience_years} سنة</Text><Text style={s.body}>{a.vehicle_types.join('، ')}</Text>{a.message?<Text style={s.note}>{a.message}</Text>:null}{a.application_status==='pending'?<Btn title="الموافقة والربط (1000 ج)" onPress={()=>accept(a.application_id)} disabled={loading}/>:<Text style={s.note}>حالة الطلب: {a.application_status}</Text>}</View>)}</View>)}</>
 :<><View style={s.section}><Text style={s.heading}>السيارات المتاحة</Text><Btn title="اقترح لي أفضل السيارات بواسطة جيميني" onPress={askGemini} secondary disabled={aiBusy}/></View>{offers.map(o=><View key={o.id} style={s.card}><Text style={s.title}>{o.make_model} {o.model_year??''}</Text><Text style={s.body}>{o.vehicle_type} • {o.city}</Text><Text style={s.body}>عمل {o.work_type==='daily'?'يومي':o.work_type==='monthly'?'شهري':'مرن'} • {o.target_amount??'الإيراد بالاتفاق'}</Text><Text style={s.note}>الوقود: {o.fuel_terms??'بالاتفاق'} • الصيانة: {o.maintenance_terms??'بالاتفاق'}</Text><Field label="رسالة للمالك (اختياري)" value={applicationMessage} onChangeText={setApplicationMessage} placeholder="عرف المالك بخبرتك"/><Btn title="التقدم للسيارة" onPress={()=>apply(o.id)} disabled={loading}/></View>)}</>}
 {matches.length>0&&<View style={s.panel}><Text style={s.heading}>روابطك المكتملة</Text><Text style={s.note}>عمولة الربط 1000 من المالك و1000 من السائق تخصم من الرصيد الداخلي. بيانات التواصل متاحة بعد نجاح الربط.</Text>{matches.map(m=><View key={m.id} style={{marginTop:8}}><Text style={s.body}>تم الربط • {matchContacts[m.id]?.full_name??'الطرف الآخر'}</Text>{matchContacts[m.id]?.phone?<Text style={s.title}>{matchContacts[m.id].phone}</Text>:null}</View>)}</View>}
 <Pressable onPress={() => void Linking.openURL("https://mis3pco.github.io/mus3b-co/")}><Text style={s.foot}>develop by Mus3p co</Text></Pressable>
 </ScrollView>
 <View style={s.tabs}>{(user.role==='owner'?[['my','سياراتي'],['create','إضافة سيارة'],['ai','جيميني'],['profile','حسابي']]:[['discover','السيارات'],['ai','جيميني'],['my','طلباتي'],['profile','حسابي']]).map(([k,v])=><Pressable key={k} onPress={()=>setTab(k as any)} style={[s.tab,tab===k&&s.tabActive]}><Text style={{color:tab===k?C.green:C.muted,fontWeight:'700',fontSize:11}}>{v}</Text></Pressable>)}<Pressable onPress={refresh} style={s.tab}><Text style={{color:C.muted,fontSize:11}}>تحديث</Text></Pressable></View>
 {loading||aiBusy?<View style={s.loading}><ActivityIndicator color={C.green}/></View>:null}
 </View>;
}
const s=StyleSheet.create({
 screen:{flex:1,backgroundColor:C.bg},auth:{padding:20,paddingTop:55,paddingBottom:35},authLogo:{width:220,height:220,alignSelf:'center',marginBottom:8},logoSmallImage:{width:76,height:76},sub:{fontSize:13,color:C.muted,textAlign:'center',marginVertical:8},panel:{backgroundColor:C.white,borderWidth:1,borderColor:C.line,borderRadius:17,padding:15,marginBottom:13},label:{color:C.ink,fontSize:13,fontWeight:'700',textAlign:'right',marginBottom:6,marginTop:7},input:{backgroundColor:'#FBFCFC',borderWidth:1,borderColor:C.line,borderRadius:11,padding:12,minHeight:46,color:C.ink,writingDirection:'rtl'},btn:{backgroundColor:C.green,borderRadius:11,padding:14,alignItems:'center',marginTop:8},btnSecondary:{backgroundColor:C.pale,borderWidth:1,borderColor:C.line},btnText:{color:C.white,fontWeight:'800'},chip:{borderWidth:1,borderColor:C.line,borderRadius:18,paddingHorizontal:12,paddingVertical:9,backgroundColor:C.white},wrap:{flexDirection:'row',flexWrap:'wrap',gap:7,marginBottom:12},message:{backgroundColor:'#FFF5E7',color:C.gold,padding:10,textAlign:'right',lineHeight:21},foot:{textAlign:'center',color:C.muted,marginTop:20,fontSize:11},header:{backgroundColor:C.white,paddingTop:45,paddingHorizontal:18,paddingBottom:14,borderBottomWidth:1,borderColor:C.line,flexDirection:'row',justifyContent:'space-between',alignItems:'center'},wallet:{color:C.green,fontWeight:'800',fontSize:12},content:{padding:14,paddingBottom:25},heading:{fontSize:19,fontWeight:'900',color:C.ink,textAlign:'right',marginBottom:9},section:{marginBottom:12},card:{backgroundColor:C.white,borderWidth:1,borderColor:C.line,borderRadius:15,padding:14,marginBottom:11},title:{fontSize:16,fontWeight:'800',color:C.ink,textAlign:'right'},body:{fontSize:13,color:C.muted,textAlign:'right',lineHeight:21,marginTop:4},note:{fontSize:11,color:C.gold,textAlign:'right',lineHeight:19,marginTop:6},applicant:{borderTopWidth:1,borderColor:C.line,marginTop:12,paddingTop:10},tabs:{backgroundColor:C.white,borderTopWidth:1,borderColor:C.line,padding:8,paddingBottom:18,flexDirection:'row',gap:5},tab:{flex:1,minHeight:40,alignItems:'center',justifyContent:'center',borderRadius:10},tabActive:{backgroundColor:C.pale},loading:{...StyleSheet.absoluteFill,backgroundColor:'#FFFFFF66',alignItems:'center',justifyContent:'center'}
});
