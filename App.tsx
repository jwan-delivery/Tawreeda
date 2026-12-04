import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps
} from 'react-native';
import type { User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './src/lib/supabase';
import { normalizeSudanPhone } from './src/lib/phone';
import type { AppRole, Delivery, DeliveryContact, DeliveryStatus, Profile } from './src/types';

const COLORS = {
  ink: '#183431',
  green: '#087E65',
  greenDark: '#06624F',
  pale: '#E8F4EF',
  background: '#F4F7F6',
  card: '#FFFFFF',
  muted: '#667875',
  border: '#DCE6E2',
  orange: '#B86B16',
  red: '#B83E3E'
};

const VEHICLE_TYPES = [
  'بوكس / دبل كابينة',
  'دفار',
  'لوري',
  'شاحنة',
  'تريلا',
  'قلاب',
  'تانكر',
  'بوكلن',
  'باص / هايس',
  'ركشة',
  'أخرى'
];

const DEMO_DELIVERIES: Delivery[] = [
  {
    id: 'demo-open-1',
    owner_id: 'demo-owner',
    driver_id: null,
    title: 'ترحيل مواد بناء',
    origin: 'بورتسودان',
    destination: 'سواكن',
    vehicle_type: 'دفار',
    pickup_date: '2026-12-08',
    price: 180000,
    notes: 'حمولة مواد بناء. التواصل بعد قبول الطلب.',
    status: 'open',
    created_at: '2026-12-03T08:00:00.000Z'
  },
  {
    id: 'demo-assigned-1',
    owner_id: 'demo-owner',
    driver_id: 'demo-driver',
    title: 'نقل بضاعة تجارية',
    origin: 'بورتسودان',
    destination: 'هيا',
    vehicle_type: 'لوري',
    pickup_date: '2026-12-10',
    price: 240000,
    notes: 'طلب تجريبي مقبول بواسطة السائق.',
    status: 'assigned',
    created_at: '2026-12-02T08:00:00.000Z'
  }
];

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  keyboardType,
  multiline
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  keyboardType?: TextInputProps['keyboardType'];
  multiline?: boolean;
}) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#98A7A2"
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        multiline={multiline}
        textAlign="right"
        style={[styles.input, multiline && styles.multilineInput]}
      />
    </View>
  );
}

function ActionButton({
  title,
  onPress,
  disabled,
  secondary,
  danger
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.button,
        secondary && styles.buttonSecondary,
        danger && styles.buttonDanger,
        disabled && styles.buttonDisabled
      ]}
    >
      <Text style={[styles.buttonText, secondary && styles.buttonSecondaryText]}>{title}</Text>
    </Pressable>
  );
}

function Chip({
  label,
  selected,
  onPress
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, selected && styles.chipSelected]}>
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function statusLabel(status: DeliveryStatus): string {
  if (status === 'open') return 'متاحة';
  if (status === 'assigned') return 'تم إسنادها';
  if (status === 'completed') return 'مكتملة';
  return 'ملغاة';
}

function money(value: number | null): string {
  if (value === null || Number.isNaN(value)) return 'السعر بالتفاهم';
  return `${new Intl.NumberFormat('en-US').format(value)} جنيه`;
}

export default function App() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [deliveryContacts, setDeliveryContacts] = useState<Record<string, DeliveryContact>>({});
  const [isDemo, setIsDemo] = useState(false);
  const [tab, setTab] = useState<'available' | 'mine' | 'create' | 'profile'>('available');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [otpStep, setOtpStep] = useState(false);
  const [pendingPhone, setPendingPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<AppRole>('owner');
  const [vehicleTypes, setVehicleTypes] = useState<string[]>([]);
  const [referral, setReferral] = useState('');

  const [title, setTitle] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [vehicleType, setVehicleType] = useState(VEHICLE_TYPES[1]);
  const [pickupDate, setPickupDate] = useState('');
  const [price, setPrice] = useState('');
  const [notes, setNotes] = useState('');

  async function loadDeliveries(forProfile: Profile) {
    const client = supabase;
    if (isDemo || !client) return;
    let query = client.from('deliveries').select('*').order('created_at', { ascending: false });
    if (forProfile.role === 'owner') {
      query = query.eq('owner_id', forProfile.id);
    } else {
      query = query.or(`status.eq.open,driver_id.eq.${forProfile.id}`);
    }
    const { data, error } = await query;
    if (error) {
      setMessage(`تعذر تحميل التوريدات: ${error.message}`);
      return;
    }

    const loaded = (data ?? []) as Delivery[];
    setDeliveries(loaded);
    const assigned = loaded.filter((item) => item.status === 'assigned' || item.status === 'completed');
    const contactEntries = await Promise.all(assigned.map(async (item) => {
      const { data: contactData, error: contactError } = await client.rpc('get_delivery_contact', {
        p_delivery_id: item.id
      });
      if (contactError || !contactData) return null;
      const contact = Array.isArray(contactData) ? contactData[0] : contactData;
      if (!contact) return null;
      return [item.id, contact as DeliveryContact] as const;
    }));
    const nextContacts: Record<string, DeliveryContact> = {};
    for (const entry of contactEntries) {
      if (entry) nextContacts[entry[0]] = entry[1];
    }
    setDeliveryContacts(nextContacts);
  }

  async function hydrateUser(user: User) {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (error) {
      setMessage(`تعذر قراءة الملف الشخصي: ${error.message}`);
      return;
    }

    const metadata = user.user_metadata ?? {};
    const p: Profile = {
      id: user.id,
      full_name: data?.full_name ?? metadata.full_name ?? 'مستخدم توريدة',
      phone: data?.phone ?? user.phone ?? '',
      role: (data?.role ?? metadata.role ?? 'owner') as AppRole,
      vehicle_types: (data?.vehicle_types ?? metadata.vehicle_types ?? []) as string[],
      referral_code: data?.referral_code ?? '',
      referred_by_code: data?.referred_by_code ?? metadata.referred_by_code ?? null
    };
    setIsDemo(false);
    setProfile(p);
    setTab(p.role === 'owner' ? 'mine' : 'available');
    await loadDeliveries(p);
  }

  useEffect(() => {
    if (!supabase) return;
    let active = true;

    const hydrate = async (user: User) => {
      if (!active) return;
      await hydrateUser(user);
    };

    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void hydrate(data.session.user);
    });

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        setTimeout(() => void hydrate(session.user), 0);
      } else if (active) {
        setProfile(null);
        setDeliveries([]);
        setDeliveryContacts({});
      }
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const visibleDeliveries = useMemo(() => {
    if (!profile) return [];
    if (profile.role === 'owner') {
      return deliveries.filter((item) => item.owner_id === profile.id);
    }
    if (tab === 'mine') {
      return deliveries.filter((item) => item.driver_id === profile.id);
    }
    return deliveries.filter((item) => item.status === 'open');
  }, [deliveries, profile, tab]);

  function startDemo(demoRole: AppRole) {
    const demoProfile: Profile = {
      id: demoRole === 'owner' ? 'demo-owner' : 'demo-driver',
      full_name: demoRole === 'owner' ? 'مستخدم تجربة المالك التجريبي' : 'سائق تجربة توريدة',
      phone: '0911111111',
      role: demoRole,
      vehicle_types: demoRole === 'driver' ? ['دفار', 'لوري', 'شاحنة'] : [],
      referral_code: 'TWD2026',
      referred_by_code: null
    };
    setIsDemo(true);
    setProfile(demoProfile);
    const demoItems = deliveries.length > 0 ? deliveries : DEMO_DELIVERIES;
    setDeliveries(demoItems);
    const demoContacts: Record<string, DeliveryContact> = {};
    for (const item of demoItems) {
      if (item.status === 'assigned' || item.status === 'completed') {
        demoContacts[item.id] = demoRole === 'owner'
          ? { full_name: 'سائق تجربة توريدة', phone: '0911111111', role: 'driver' }
          : { full_name: 'مستخدم تجربة المالك التجريبي', phone: '0911111111', role: 'owner' };
      }
    }
    setDeliveryContacts(demoContacts);
    setTab(demoRole === 'owner' ? 'mine' : 'available');
    setMessage('أنت الآن في وضع التجربة. البيانات المعروضة تجريبية ومحفوظة داخل الجلسة فقط.');
  }

  function toggleVehicle(type: string) {
    setVehicleTypes((current) =>
      current.includes(type) ? current.filter((item) => item !== type) : [...current, type]
    );
  }

  async function submitAuth() {
    setMessage('');
    if (!supabase) {
      setMessage('اربط التطبيق بمشروع Supabase أولاً لتفعيل التسجيل الحقيقي. يمكنك تجربة الواجهات من أزرار التجربة.');
      return;
    }
    if (!phone.trim() || !password) {
      setMessage('أدخل رقم الهاتف وكلمة المرور.');
      return;
    }
    if (password.length < 8) {
      setMessage('كلمة المرور يجب ألا تقل عن 8 أحرف.');
      return;
    }

    setLoading(true);
    try {
      const normalizedPhone = normalizeSudanPhone(phone);
      if (authMode === 'signin') {
        const { data, error } = await supabase.auth.signInWithPassword({
          phone: normalizedPhone,
          password
        });
        if (error) throw error;
        if (data.user) await hydrateUser(data.user);
        setMessage('تم تسجيل الدخول بنجاح.');
      } else {
        if (fullName.trim().split(/\s+/).length < 4) {
          throw new Error('اكتب الاسم الرباعي كاملاً.');
        }
        if (role === 'driver' && vehicleTypes.length === 0) {
          throw new Error('حدد نوع عربية واحداً على الأقل تستطيع قيادته.');
        }
        if (role === 'driver' && !referral.trim()) {
          throw new Error('رقم الإحالة مطلوب للسائق. أدخل الرقم الذي حصلت عليه من صاحب الدعوة.');
        }

        const { data, error } = await supabase.auth.signUp({
          phone: normalizedPhone,
          password,
          options: {
            data: {
              full_name: fullName.trim(),
              role,
              vehicle_types: role === 'driver' ? vehicleTypes : [],
              referred_by_code: referral.trim().toUpperCase() || null
            }
          }
        });
        if (error) throw error;

        if (data.session && data.user) {
          await hydrateUser(data.user);
          setMessage('تم إنشاء الحساب بنجاح.');
        } else {
          setPendingPhone(normalizedPhone);
          setOtpStep(true);
          setMessage('أدخل رمز التحقق الذي وصلك برسالة SMS لإكمال التسجيل.');
        }
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'حدث خطأ غير متوقع.');
    } finally {
      setLoading(false);
    }
  }

  async function verifyPhone() {
    if (!supabase) return;
    if (otp.trim().length < 4) {
      setMessage('أدخل رمز التحقق بشكل صحيح.');
      return;
    }
    setLoading(true);
    setMessage('');
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        phone: pendingPhone,
        token: otp.trim(),
        type: 'sms'
      });
      if (error) throw error;
      if (data.user) await hydrateUser(data.user);
      setOtpStep(false);
      setMessage('تم تأكيد رقم الهاتف وإنشاء الحساب.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'تعذر تأكيد رقم الهاتف.');
    } finally {
      setLoading(false);
    }
  }

  async function refresh() {
    if (isDemo) {
      setDeliveries(DEMO_DELIVERIES);
      setMessage('تم تحديث بيانات العرض التجريبي.');
      return;
    }
    if (profile) await loadDeliveries(profile);
  }

  async function createDelivery() {
    if (!profile || profile.role !== 'owner') return;
    setMessage('');
    if (!title.trim() || !origin.trim() || !destination.trim()) {
      setMessage('أكمل اسم التوريدة ومكان التحميل والوجهة.');
      return;
    }
    const parsedPrice = price.trim() ? Number(price.replace(/,/g, '')) : null;
    if (parsedPrice !== null && (!Number.isFinite(parsedPrice) || parsedPrice < 0)) {
      setMessage('أدخل سعراً صحيحاً أو اترك خانة السعر فارغة.');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        owner_id: profile.id,
        driver_id: null,
        title: title.trim(),
        origin: origin.trim(),
        destination: destination.trim(),
        vehicle_type: vehicleType,
        pickup_date: pickupDate.trim() || null,
        price: parsedPrice,
        notes: notes.trim() || null,
        status: 'open'
      };

      if (isDemo) {
        const item: Delivery = {
          ...payload,
          id: `demo-${Date.now()}`,
          status: 'open',
          created_at: new Date().toISOString()
        };
        setDeliveries((current) => [item, ...current]);
      } else {
        if (!supabase) throw new Error('إعدادات قاعدة البيانات غير موجودة.');
        const { error } = await supabase.from('deliveries').insert(payload);
        if (error) throw error;
        await loadDeliveries(profile);
      }

      setTitle('');
      setOrigin('');
      setDestination('');
      setPickupDate('');
      setPrice('');
      setNotes('');
      setTab('mine');
      setMessage('تم نشر التوريدة بنجاح.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'تعذر نشر التوريدة.');
    } finally {
      setLoading(false);
    }
  }

  async function claimDelivery(id: string) {
    if (!profile || profile.role !== 'driver') return;
    setLoading(true);
    setMessage('');
    try {
      if (isDemo) {
        setDeliveries((current) =>
          current.map((item) =>
            item.id === id && item.status === 'open'
              ? { ...item, driver_id: profile.id, status: 'assigned' }
              : item
          )
        );
        setDeliveryContacts((current) => ({
          ...current,
          [id]: { full_name: 'مستخدم تجربة المالك التجريبي', phone: '0911111111', role: 'owner' }
        }));
      } else {
        if (!supabase) throw new Error('إعدادات قاعدة البيانات غير موجودة.');
        const { error } = await supabase.rpc('claim_delivery', { p_delivery_id: id });
        if (error) throw error;
        await loadDeliveries(profile);
      }
      setTab('mine');
      setMessage('تم قبول التوريدة. راجع تفاصيلها في تبويب توريداتي.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'تعذر قبول التوريدة.');
    } finally {
      setLoading(false);
    }
  }

  async function finishDelivery(id: string) {
    if (!profile) return;
    setLoading(true);
    setMessage('');
    try {
      if (isDemo) {
        setDeliveries((current) =>
          current.map((item) => item.id === id ? { ...item, status: 'completed' } : item)
        );
      } else {
        if (!supabase) throw new Error('إعدادات قاعدة البيانات غير موجودة.');
        const { error } = await supabase.rpc('complete_delivery', { p_delivery_id: id });
        if (error) throw error;
        await loadDeliveries(profile);
      }
      setMessage('تم تحديث حالة التوريدة إلى مكتملة.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'تعذر تحديث حالة التوريدة.');
    } finally {
      setLoading(false);
    }
  }

  async function cancelDelivery(id: string) {
    if (!profile) return;
    Alert.alert('إلغاء التوريدة', 'هل تريد إلغاء هذا الطلب؟', [
      { text: 'رجوع', style: 'cancel' },
      {
        text: 'إلغاء الطلب',
        style: 'destructive',
        onPress: async () => {
          setLoading(true);
          try {
            if (isDemo) {
              setDeliveries((current) =>
                current.map((item) => item.id === id ? { ...item, status: 'cancelled' } : item)
              );
            } else {
              if (!supabase) throw new Error('إعدادات قاعدة البيانات غير موجودة.');
              const { error } = await supabase.rpc('cancel_delivery', { p_delivery_id: id });
              if (error) throw error;
              await loadDeliveries(profile);
            }
            setMessage('تم إلغاء التوريدة.');
          } catch (error) {
            setMessage(error instanceof Error ? error.message : 'تعذر إلغاء التوريدة.');
          } finally {
            setLoading(false);
          }
        }
      }
    ]);
  }

  function signOut() {
    if (isDemo) {
      setProfile(null);
      setDeliveries([]);
      setDeliveryContacts({});
      setIsDemo(false);
      setMessage('انتهت جلسة التجربة.');
      return;
    }
    void supabase?.auth.signOut();
    setProfile(null);
    setDeliveries([]);
    setDeliveryContacts({});
  }

  function requestDeleteAccount() {
    Alert.alert(
      'حذف الحساب نهائياً',
      'سيتم حذف حسابك وبيانات ملفك الشخصي. وقد تُحذف معه التوريدات المرتبطة به.',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حذف الحساب',
          style: 'destructive',
          onPress: async () => {
            if (isDemo) {
              signOut();
              return;
            }
            if (!supabase) return;
            setLoading(true);
            try {
              const { error } = await supabase.functions.invoke('delete-account', { body: {} });
              if (error) throw error;
              setProfile(null);
              setDeliveries([]);
              setDeliveryContacts({});
              setMessage('تم إرسال طلب حذف الحساب.');
            } catch (error) {
              setMessage(error instanceof Error ? error.message : 'تعذر حذف الحساب حالياً.');
            } finally {
              setLoading(false);
            }
          }
        }
      ]
    );
  }

  if (!profile) {
    return (
      <View style={styles.screen}>
        <StatusBar barStyle="dark-content" />
        <ScrollView contentContainerStyle={styles.authScroll} keyboardShouldPersistTaps="handled">
          <View style={styles.brandMark}><Text style={styles.brandMarkText}>ت</Text></View>
          <Text style={styles.brandTitle}>توريدة</Text>
          <Text style={styles.subtitle}>نظّم طلبات النقل واربط أصحاب التوريدات بالسائقين.</Text>

          {!isSupabaseConfigured && (
            <View style={styles.demoNotice}>
              <Text style={styles.demoNoticeTitle}>نسخة تجربة أولية</Text>
              <Text style={styles.demoNoticeText}>
                قاعدة البيانات لم تُربط بعد. جرّب الشاشات والعمليات بحسابات تجريبية، أو أضف مفاتيح Supabase لتفعيل التسجيل الحقيقي.
              </Text>
            </View>
          )}

          {otpStep ? (
            <View style={styles.panel}>
              <Text style={styles.sectionTitle}>تأكيد رقم الهاتف</Text>
              <Text style={styles.helper}>أدخل رمز SMS المرسل إلى {pendingPhone}</Text>
              <Field label="رمز التحقق" value={otp} onChangeText={setOtp} keyboardType="number-pad" placeholder="123456" />
              <ActionButton title={loading ? 'جارٍ التحقق...' : 'تأكيد الرقم'} onPress={verifyPhone} disabled={loading} />
            </View>
          ) : (
            <View style={styles.panel}>
              <View style={styles.segment}>
                <Pressable onPress={() => { setAuthMode('signin'); setMessage(''); }} style={[styles.segmentItem, authMode === 'signin' && styles.segmentActive]}>
                  <Text style={[styles.segmentText, authMode === 'signin' && styles.segmentTextActive]}>تسجيل الدخول</Text>
                </Pressable>
                <Pressable onPress={() => { setAuthMode('signup'); setMessage(''); }} style={[styles.segmentItem, authMode === 'signup' && styles.segmentActive]}>
                  <Text style={[styles.segmentText, authMode === 'signup' && styles.segmentTextActive]}>حساب جديد</Text>
                </Pressable>
              </View>

              {authMode === 'signup' && (
                <>
                  <Field label="الاسم الرباعي" value={fullName} onChangeText={setFullName} placeholder="الاسم الأول الثاني الثالث الرابع" />
                  <Text style={styles.fieldLabel}>نوع الحساب</Text>
                  <View style={styles.chipRow}>
                    <Chip label="صاحب توريدة" selected={role === 'owner'} onPress={() => setRole('owner')} />
                    <Chip label="سائق" selected={role === 'driver'} onPress={() => setRole('driver')} />
                  </View>
                  {role === 'driver' && (
                    <>
                      <Text style={styles.fieldLabel}>العربات التي تستطيع قيادتها</Text>
                      <Text style={styles.helper}>يمكنك اختيار أكثر من نوع.</Text>
                      <View style={styles.chipWrap}>
                        {VEHICLE_TYPES.map((type) => (
                          <Chip key={type} label={type} selected={vehicleTypes.includes(type)} onPress={() => toggleVehicle(type)} />
                        ))}
                      </View>
                      <Field label="رقم الإحالة (مطلوب للسائق)" value={referral} onChangeText={setReferral} placeholder="أدخل رقم إحالة من دعاك" />
                    </>
                  )}
                </>
              )}
              <Field label="رقم الهاتف" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="0912345678" />
              <Field label="كلمة المرور" value={password} onChangeText={setPassword} secureTextEntry placeholder="8 أحرف على الأقل" />
              <ActionButton
                title={loading ? 'جارٍ التنفيذ...' : authMode === 'signin' ? 'دخول' : 'إنشاء الحساب'}
                onPress={submitAuth}
                disabled={loading || !isSupabaseConfigured}
              />
            </View>
          )}

          {message ? <Text style={styles.message}>{message}</Text> : null}
          <View style={styles.demoPanel}>
            <Text style={styles.sectionTitle}>جرّب التطبيق الآن</Text>
            <Text style={styles.helper}>هذه الحسابات للعرض فقط ولا تحتاج إلى تسجيل.</Text>
            <ActionButton title="تجربة كصاحب توريدة" onPress={() => startDemo('owner')} secondary />
            <ActionButton title="تجربة كسائق" onPress={() => startDemo('driver')} secondary />
          </View>
          <Text style={styles.footerNote}>توريدة • نسخة الاختبار البشري</Text>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.headerBrand}>توريدة</Text>
            <Text style={styles.headerGreeting}>مرحباً، {profile.full_name.split(' ')[0]}</Text>
          </View>
          <View style={styles.profileBadge}>
            <Text style={styles.profileBadgeText}>{profile.role === 'owner' ? 'مالك' : 'سائق'}</Text>
          </View>
        </View>
        {isDemo && <Text style={styles.headerDemo}>وضع التجربة • البيانات غير حقيقية</Text>}
      </View>

      {message ? (
        <Pressable onPress={() => setMessage('')} style={styles.messageBar}>
          <Text style={styles.messageBarText}>{message}</Text>
        </Pressable>
      ) : null}

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {tab === 'create' && profile.role === 'owner' ? (
          <View style={styles.panel}>
            <Text style={styles.sectionTitle}>أنشئ توريدة جديدة</Text>
            <Text style={styles.helper}>أدخل تفاصيل النقل حتى تظهر للسائقين المناسبين.</Text>
            <Field label="اسم التوريدة / نوع الحمولة" value={title} onChangeText={setTitle} placeholder="مثلاً: مواد بناء أو بضاعة" />
            <Field label="مكان التحميل" value={origin} onChangeText={setOrigin} placeholder="المدينة أو المنطقة" />
            <Field label="الوجهة" value={destination} onChangeText={setDestination} placeholder="إلى أين؟" />
            <Text style={styles.fieldLabel}>نوع العربية المطلوبة</Text>
            <View style={styles.chipWrap}>
              {VEHICLE_TYPES.map((type) => (
                <Chip key={type} label={type} selected={vehicleType === type} onPress={() => setVehicleType(type)} />
              ))}
            </View>
            <Field label="تاريخ التحميل (اختياري)" value={pickupDate} onChangeText={setPickupDate} placeholder="YYYY-MM-DD" />
            <Field label="المبلغ بالجنيه (اختياري)" value={price} onChangeText={setPrice} keyboardType="numeric" placeholder="مثلاً 150000" />
            <Field label="تفاصيل إضافية (اختياري)" value={notes} onChangeText={setNotes} multiline placeholder="أي معلومة تساعد السائق على فهم الطلب" />
            <ActionButton title={loading ? 'جارٍ النشر...' : 'نشر التوريدة'} onPress={createDelivery} disabled={loading} />
          </View>
        ) : tab === 'profile' ? (
          <View style={styles.panel}>
            <Text style={styles.sectionTitle}>حسابي</Text>
            <Text style={styles.profileName}>{profile.full_name}</Text>
            <Text style={styles.profileDetail}>{profile.phone}</Text>
            <View style={styles.divider} />
            <Text style={styles.fieldLabel}>نوع الحساب</Text>
            <Text style={styles.profileDetail}>{profile.role === 'owner' ? 'صاحب توريدة' : 'سائق'}</Text>
            {profile.role === 'driver' && (
              <>
                <Text style={styles.fieldLabel}>العربات التي تقودها</Text>
                <View style={styles.chipWrap}>
                  {profile.vehicle_types.map((type) => <Chip key={type} label={type} selected onPress={() => {}} />)}
                </View>
              </>
            )}
            <Text style={styles.fieldLabel}>رقم إحالتك</Text>
            <Text style={styles.referralCode}>{profile.referral_code || 'يظهر بعد ربط قاعدة البيانات'}</Text>
            <Text style={styles.helper}>احتفظ برقم الإحالة لمشاركته مع من تدعوهم إلى توريدة.</Text>
            {isDemo ? <ActionButton title={profile.role === 'owner' ? 'التبديل لتجربة السائق' : 'التبديل لتجربة صاحب التوريدة'} onPress={() => startDemo(profile.role === 'owner' ? 'driver' : 'owner')} secondary /> : null}
            <ActionButton title="حذف الحساب" onPress={requestDeleteAccount} danger />
            <ActionButton title="تسجيل الخروج" onPress={signOut} secondary />
          </View>
        ) : (
          <>
            <View style={styles.sectionHeader}>
              <View>
                <Text style={styles.sectionTitle}>
                  {profile.role === 'owner' ? 'توريداتي' : tab === 'mine' ? 'التوريدات المقبولة' : 'التوريدات المتاحة'}
                </Text>
                <Text style={styles.helper}>{visibleDeliveries.length} طلب</Text>
              </View>
              <Pressable onPress={refresh} style={styles.refreshButton}>
                <Text style={styles.refreshText}>تحديث</Text>
              </Pressable>
            </View>

            {profile.role === 'driver' && tab === 'available' ? (
              <View style={styles.infoStrip}>
                <Text style={styles.infoStripText}>تظهر هنا الطلبات المفتوحة. لن تستطيع قبول توريدة إلا إذا كان نوع عربتها ضمن اختياراتك.</Text>
              </View>
            ) : null}

            {visibleDeliveries.length === 0 ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptyTitle}>ما في توريدات هنا حالياً</Text>
                <Text style={styles.helper}>
                  {profile.role === 'owner' ? 'أضف أول توريدة ليشوفها السائقون.' : 'ارجع لاحقاً أو حدّث القائمة لعرض الطلبات الجديدة.'}
                </Text>
              </View>
            ) : visibleDeliveries.map((item) => (
              <View key={item.id} style={styles.deliveryCard}>
                <View style={styles.cardTop}>
                  <Text style={styles.deliveryTitle}>{item.title}</Text>
                  <Text style={[styles.status, item.status === 'open' ? styles.statusOpen : item.status === 'completed' ? styles.statusDone : styles.statusAssigned]}>
                    {statusLabel(item.status)}
                  </Text>
                </View>
                <Text style={styles.route}>{item.origin}  ←  {item.destination}</Text>
                <View style={styles.detailsRow}>
                  <Text style={styles.detailPill}>{item.vehicle_type}</Text>
                  <Text style={styles.detailText}>{item.pickup_date || 'موعد التحميل بالتنسيق'}</Text>
                </View>
                <Text style={styles.price}>{money(item.price)}</Text>
                {item.notes ? <Text style={styles.notes}>{item.notes}</Text> : null}

                {profile.role === 'driver' && item.status === 'open' && (
                  <ActionButton title="قبول التوريدة" onPress={() => claimDelivery(item.id)} disabled={loading || !profile.vehicle_types.includes(item.vehicle_type)} />
                )}
                {profile.role === 'driver' && item.status === 'open' && !profile.vehicle_types.includes(item.vehicle_type) && (
                  <Text style={styles.helper}>نوع العربية المطلوبة غير موجود ضمن عرباتك المسجلة.</Text>
                )}
                {item.status === 'assigned' && item.driver_id === profile.id && (
                  <ActionButton title="تأكيد اكتمال التوريدة" onPress={() => finishDelivery(item.id)} disabled={loading} />
                )}
                {item.status === 'assigned' && item.driver_id && (
                  <View style={styles.contactBox}>
                    <Text style={styles.contactHeading}>{profile.role === 'owner' ? 'بيانات السائق المستلم' : 'بيانات صاحب التوريدة'}</Text>
                    <Text style={styles.contactName}>{deliveryContacts[item.id]?.full_name || 'جارٍ تحميل بيانات الطرف الآخر...'}</Text>
                    {deliveryContacts[item.id]?.phone ? (
                      <Text style={styles.contactPhone}>{deliveryContacts[item.id].phone}</Text>
                    ) : null}
                  </View>
                )}
                {profile.role === 'owner' && item.status === 'open' && (
                  <ActionButton title="إلغاء التوريدة" onPress={() => cancelDelivery(item.id)} secondary disabled={loading} />
                )}
                {item.status === 'completed' && <Text style={styles.completedText}>اكتملت هذه التوريدة.</Text>}
              </View>
            ))}
          </>
        )}
      </ScrollView>

      <View style={styles.tabBar}>
        {profile.role === 'driver' ? (
          <>
            <TabButton label="المتاح" active={tab === 'available'} onPress={() => setTab('available')} />
            <TabButton label="توريداتي" active={tab === 'mine'} onPress={() => setTab('mine')} />
          </>
        ) : (
          <>
            <TabButton label="توريداتي" active={tab === 'mine'} onPress={() => setTab('mine')} />
            <TabButton label="إضافة طلب" active={tab === 'create'} onPress={() => setTab('create')} />
          </>
        )}
        <TabButton label="حسابي" active={tab === 'profile'} onPress={() => setTab('profile')} />
      </View>
      {loading && <View style={styles.loadingOverlay}><ActivityIndicator color={COLORS.green} size="large" /></View>}
    </View>
  );
}

function TabButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.tabButton, active && styles.tabButtonActive]}>
      <Text style={[styles.tabButtonText, active && styles.tabButtonTextActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  authScroll: { paddingHorizontal: 20, paddingTop: 48, paddingBottom: 36 },
  brandMark: { width: 62, height: 62, borderRadius: 20, backgroundColor: COLORS.green, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 12 },
  brandMarkText: { color: '#FFFFFF', fontSize: 32, fontWeight: '800' },
  brandTitle: { color: COLORS.ink, fontSize: 30, fontWeight: '800', textAlign: 'center', writingDirection: 'rtl' },
  subtitle: { color: COLORS.muted, fontSize: 14, textAlign: 'center', writingDirection: 'rtl', lineHeight: 23, marginTop: 6, marginBottom: 22 },
  demoNotice: { backgroundColor: '#FFF6E9', borderColor: '#F0D7B1', borderWidth: 1, padding: 14, borderRadius: 14, marginBottom: 14 },
  demoNoticeTitle: { color: '#8B551A', fontWeight: '800', textAlign: 'right', marginBottom: 5 },
  demoNoticeText: { color: '#795D3A', textAlign: 'right', writingDirection: 'rtl', lineHeight: 21 },
  panel: { backgroundColor: COLORS.card, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border, padding: 16, marginBottom: 15 },
  sectionTitle: { fontSize: 20, fontWeight: '800', color: COLORS.ink, textAlign: 'right', writingDirection: 'rtl' },
  helper: { fontSize: 12, color: COLORS.muted, textAlign: 'right', writingDirection: 'rtl', lineHeight: 19, marginTop: 5, marginBottom: 7 },
  segment: { flexDirection: 'row', backgroundColor: '#EEF3F1', borderRadius: 12, padding: 4, marginBottom: 15 },
  segmentItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderRadius: 9 },
  segmentActive: { backgroundColor: COLORS.green },
  segmentText: { color: COLORS.muted, fontWeight: '700' },
  segmentTextActive: { color: '#FFFFFF' },
  fieldWrap: { marginBottom: 13 },
  fieldLabel: { color: COLORS.ink, fontSize: 13, fontWeight: '700', textAlign: 'right', writingDirection: 'rtl', marginBottom: 6, marginTop: 7 },
  input: { backgroundColor: '#FBFCFC', borderWidth: 1, borderColor: COLORS.border, borderRadius: 11, paddingHorizontal: 13, paddingVertical: 12, color: COLORS.ink, fontSize: 14, writingDirection: 'rtl', minHeight: 47 },
  multilineInput: { minHeight: 92, textAlignVertical: 'top' },
  chipRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4, marginBottom: 10 },
  chip: { borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 20, backgroundColor: '#FFFFFF' },
  chipSelected: { backgroundColor: COLORS.pale, borderColor: COLORS.green },
  chipText: { color: COLORS.muted, fontSize: 12, fontWeight: '600', writingDirection: 'rtl' },
  chipTextSelected: { color: COLORS.greenDark },
  button: { backgroundColor: COLORS.green, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingVertical: 14, paddingHorizontal: 14, marginTop: 8, minHeight: 47 },
  buttonSecondary: { backgroundColor: '#FFFFFF', borderColor: COLORS.border, borderWidth: 1 },
  buttonDanger: { backgroundColor: COLORS.red },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14, writingDirection: 'rtl' },
  buttonSecondaryText: { color: COLORS.ink },
  message: { color: COLORS.orange, backgroundColor: '#FFF7EA', padding: 11, borderRadius: 10, textAlign: 'right', writingDirection: 'rtl', lineHeight: 20, marginBottom: 12 },
  demoPanel: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 16, padding: 15, backgroundColor: '#FFFFFF', marginTop: 4 },
  footerNote: { textAlign: 'center', color: '#9AA8A3', fontSize: 11, marginTop: 14 },
  header: { backgroundColor: '#FFFFFF', paddingTop: 48, paddingBottom: 15, paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerBrand: { color: COLORS.green, fontWeight: '900', fontSize: 23, textAlign: 'right' },
  headerGreeting: { color: COLORS.muted, fontSize: 12, textAlign: 'right', marginTop: 2 },
  profileBadge: { backgroundColor: COLORS.pale, paddingVertical: 8, paddingHorizontal: 13, borderRadius: 18 },
  profileBadgeText: { color: COLORS.greenDark, fontWeight: '800', fontSize: 12 },
  headerDemo: { color: COLORS.orange, textAlign: 'right', fontSize: 11, marginTop: 9 },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 24 },
  messageBar: { backgroundColor: '#FFF6E9', paddingHorizontal: 14, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#F0D7B1' },
  messageBarText: { color: '#795D3A', textAlign: 'right', writingDirection: 'rtl', fontSize: 12, lineHeight: 19 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 13 },
  refreshButton: { backgroundColor: COLORS.pale, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 13 },
  refreshText: { color: COLORS.greenDark, fontWeight: '800', fontSize: 12 },
  infoStrip: { borderRadius: 12, backgroundColor: '#EAF2FF', padding: 12, marginBottom: 12 },
  infoStripText: { color: '#355879', textAlign: 'right', writingDirection: 'rtl', fontSize: 12, lineHeight: 19 },
  emptyState: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 24, alignItems: 'center', marginTop: 7, borderWidth: 1, borderColor: COLORS.border },
  emptyTitle: { color: COLORS.ink, fontWeight: '800', fontSize: 16 },
  deliveryCard: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, padding: 15, marginBottom: 12 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  deliveryTitle: { color: COLORS.ink, fontSize: 16, fontWeight: '800', flex: 1, textAlign: 'right', writingDirection: 'rtl' },
  status: { paddingVertical: 5, paddingHorizontal: 9, borderRadius: 12, overflow: 'hidden', fontSize: 10, fontWeight: '800' },
  statusOpen: { color: COLORS.greenDark, backgroundColor: COLORS.pale },
  statusAssigned: { color: '#855A14', backgroundColor: '#FFF2D9' },
  statusDone: { color: '#355879', backgroundColor: '#EAF2FF' },
  route: { color: COLORS.ink, fontSize: 14, fontWeight: '700', textAlign: 'right', writingDirection: 'rtl', marginTop: 13 },
  detailsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  detailPill: { color: COLORS.greenDark, backgroundColor: COLORS.pale, paddingVertical: 5, paddingHorizontal: 9, borderRadius: 10, fontSize: 11, fontWeight: '700' },
  detailText: { color: COLORS.muted, fontSize: 11 },
  price: { color: COLORS.greenDark, fontSize: 17, fontWeight: '900', textAlign: 'right', marginTop: 10 },
  notes: { color: COLORS.muted, fontSize: 12, lineHeight: 20, textAlign: 'right', writingDirection: 'rtl', marginTop: 6 },
  completedText: { color: COLORS.greenDark, textAlign: 'right', marginTop: 12, fontWeight: '700' },
  contactBox: { backgroundColor: '#F0F7F4', borderRadius: 12, padding: 12, marginTop: 12, borderWidth: 1, borderColor: COLORS.border },
  contactHeading: { color: COLORS.greenDark, fontSize: 12, fontWeight: '800', textAlign: 'right' },
  contactName: { color: COLORS.ink, fontSize: 14, fontWeight: '700', textAlign: 'right', marginTop: 6 },
  contactPhone: { color: COLORS.greenDark, fontSize: 16, fontWeight: '900', textAlign: 'right', marginTop: 4 },
  profileName: { color: COLORS.ink, fontWeight: '800', fontSize: 18, textAlign: 'right', marginTop: 14 },
  profileDetail: { color: COLORS.muted, textAlign: 'right', marginTop: 5, writingDirection: 'rtl' },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: 15 },
  referralCode: { color: COLORS.greenDark, fontSize: 20, fontWeight: '900', textAlign: 'right', letterSpacing: 2, marginTop: 4 },
  tabBar: { flexDirection: 'row', backgroundColor: '#FFFFFF', borderTopColor: COLORS.border, borderTopWidth: 1, paddingHorizontal: 8, paddingTop: 8, paddingBottom: 17, gap: 7 },
  tabButton: { flex: 1, minHeight: 42, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  tabButtonActive: { backgroundColor: COLORS.pale },
  tabButtonText: { color: COLORS.muted, fontSize: 11, fontWeight: '700' },
  tabButtonTextActive: { color: COLORS.greenDark },
  loadingOverlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(255,255,255,0.35)', alignItems: 'center', justifyContent: 'center' }
});
