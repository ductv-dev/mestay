// Pricing Plan Tilt (21st.dev, @vovalopuh13), chuyển sang tiếng Việt, giá VND và giá trả theo năm tùy gói.
// Nút của gói đang chọn mở email tư vấn soạn sẵn tên gói và kỳ thanh toán.
import * as React from 'react';
import {
  AnimatePresence,
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion';
import { Check, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';

export type Billing = 'monthly' | 'yearly';

export interface Plan {
  id: string;
  name: string;
  tagline: string | null;
  /** Giá mỗi tháng khi trả theo tháng (VND). */
  monthly: number;
  /** Giá mỗi tháng khi trả theo năm (VND); null là gói chỉ bán theo tháng. */
  yearly: number | null;
  features: string[];
  /** Gói đề xuất: viền sáng chạy quanh và nhãn "Đề xuất". */
  popular?: boolean;
}

export interface PricingPlanTiltProps {
  plans: Plan[];
  /** Email nhận yêu cầu tư vấn. Để trống thì nút chỉ chọn gói. */
  email: string;
  /** Gói được chọn sẵn khi mở trang. */
  defaultPlanId?: string;
  className?: string;
}

const TANGERINE = '#ff8a1f';
const GRADIENT = `linear-gradient(125deg,var(--primary),${TANGERINE})`;
const vnd = new Intl.NumberFormat('vi-VN');

/** Giá mỗi tháng theo kỳ thanh toán; gói không có giá năm thì vẫn tính theo tháng. */
const priceOf = (plan: Plan, billing: Billing) => (billing === 'yearly' && plan.yearly !== null ? plan.yearly : plan.monthly);

/** Phần trăm rẻ hơn khi trả theo năm, làm tròn xuống để không hứa quá. */
const savingOf = (plan: Plan) => (plan.yearly !== null && plan.monthly > 0 ? Math.floor((1 - plan.yearly / plan.monthly) * 100) : 0);

function mailto(email: string, plan: Plan, billing: Billing) {
  const yearly = billing === 'yearly' && plan.yearly !== null;
  const period = yearly ? 'trả theo năm' : 'trả theo tháng';
  const subject = `Tư vấn gói ${plan.name} (${period}) - MeStay`;
  const body = [
    `Chào MeStay, tôi quan tâm gói ${plan.name}, ${period} (${vnd.format(priceOf(plan, billing))} đ/tháng).`,
    'Số tòa và tổng số phòng: ',
    'Hình thức cho thuê (ngày, tháng hoặc cả hai): ',
    'Số điện thoại liên hệ: ',
  ].join('\r\n');
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Chữ số lăn lên hoặc xuống khi giá đổi; dấu chấm hàng nghìn đứng yên. */
function Roll({ text, dir }: { text: string; dir: 1 | -1 }) {
  const reduce = useReducedMotion();
  return (
    <span className="inline-flex tabular-nums">
      <span className="sr-only">{text}</span>
      {text.split('').map((d, i, a) => (
        // Khóa tính từ phải sang để hàng đơn vị luôn khớp nhau khi số chữ số thay đổi.
        <span key={a.length - i} className="relative inline-block h-[1.1em] overflow-hidden" aria-hidden>
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            <motion.span
              key={d}
              className="inline-block"
              initial={{ y: reduce ? 0 : `${dir * 110}%`, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: reduce ? 0 : `${-dir * 110}%`, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 22, delay: i * 0.04 }}
            >
              {d}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  );
}

interface PlanCardProps {
  plan: Plan;
  billing: Billing;
  dir: 1 | -1;
  email: string;
  selected: boolean;
  dim: boolean;
  onPick: () => void;
}

function PlanCard({ plan, billing, dir, email, selected, dim, onPick }: PlanCardProps) {
  const reduce = useReducedMotion();
  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const rx = useSpring(useTransform(my, [0, 1], [11, -11]), { stiffness: 160, damping: 14 });
  const ry = useSpring(useTransform(mx, [0, 1], [-13, 13]), { stiffness: 160, damping: 14 });
  const lift = useSpring(0, { stiffness: 200, damping: 16 });
  const gx = useTransform(mx, (v) => `${v * 100}%`);
  const gy = useTransform(my, (v) => `${v * 100}%`);
  const glare = useMotionTemplate`radial-gradient(180px circle at ${gx} ${gy}, rgba(255,255,255,0.35), transparent 60%)`;
  const free = plan.monthly === 0;
  const note = free ? 'Không mất phí'
    : billing === 'monthly' ? 'Thanh toán hằng tháng'
      : plan.yearly !== null ? `Thanh toán ${vnd.format(plan.yearly * 12)} đ mỗi năm`
        : 'Chỉ thanh toán theo tháng';

  // Gói đang chọn: nút thành link email tư vấn. Gói khác: nút để chọn.
  const link = selected && email !== '';
  // Nút bị thay bằng link khi chọn: đưa focus sang link để người dùng bàn phím không bị mất chỗ.
  const linkRef = React.useRef<HTMLAnchorElement>(null);
  const picked = React.useRef(false);
  React.useEffect(() => {
    if (!selected || !picked.current) return;
    picked.current = false;
    linkRef.current?.focus({ preventScroll: true });
  }, [selected]);
  const ctaClass = cn(
    'relative mt-6 inline-flex min-h-11 w-full items-center justify-center gap-1.5 overflow-hidden rounded-xl px-3 text-center text-sm font-semibold outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
    selected ? 'text-white' : 'border border-border bg-background hover:border-primary/60',
  );
  const ctaMotion = {
    whileTap: reduce ? undefined : { scale: 0.94 },
    whileHover: reduce ? undefined : { y: -2 },
    style: { transform: 'translateZ(36px)' },
  };
  const ctaContent = (
    <>
      {selected && <motion.span layoutId="plan-cta" className="absolute inset-0" style={{ background: GRADIENT }} transition={{ type: 'spring', stiffness: 300, damping: 24 }} />}
      <span className="relative inline-flex items-center gap-1.5">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={selected ? 's' : 'n'}
            className="inline-flex items-center gap-1.5"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.15 }}
          >
            {selected && (
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.1, duration: 0.3 }} />
              </svg>
            )}
            {link ? 'Nhận tư vấn' : selected ? 'Đã chọn' : 'Chọn gói này'}
          </motion.span>
        </AnimatePresence>
      </span>
    </>
  );

  return (
    <motion.li
      className="relative list-none"
      style={{ perspective: 900 }}
      onPointerMove={(e) => {
        const b = e.currentTarget.getBoundingClientRect();
        mx.set((e.clientX - b.left) / b.width);
        my.set((e.clientY - b.top) / b.height);
        lift.set(40);
      }}
      onPointerLeave={() => { mx.set(0.5); my.set(0.5); lift.set(0); }}
      animate={{ opacity: dim ? 0.7 : 1, scale: dim ? 0.98 : 1 }}
      transition={{ duration: 0.3 }}
    >
      <motion.div
        style={{ rotateX: reduce ? 0 : rx, rotateY: reduce ? 0 : ry, z: reduce ? 0 : lift, transformStyle: 'preserve-3d' }}
        className={cn(
          'relative flex h-full flex-col overflow-hidden rounded-2xl border bg-card p-6 text-foreground shadow-sm shadow-cream-200/40',
          selected ? 'border-transparent' : plan.popular ? 'border-primary/50' : 'border-border',
        )}
      >
        {/* Viền sáng chạy quanh gói đề xuất, viền đậm cố định quanh gói đang chọn. */}
        {(plan.popular || selected) && (
          <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
            <motion.span
              className="absolute top-1/2 left-1/2 aspect-square w-[250%] -translate-x-1/2 -translate-y-1/2"
              style={{ background: `conic-gradient(from 0deg, transparent 0 60%, ${TANGERINE}, var(--primary), transparent)`, opacity: selected ? 0.9 : 0.5 }}
              animate={reduce ? undefined : { rotate: 360 }}
              transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
            />
            <span className="absolute inset-[1.5px] rounded-[14.5px] bg-card" />
          </span>
        )}
        {!reduce && <motion.span aria-hidden className="pointer-events-none absolute inset-0 rounded-2xl mix-blend-soft-light" style={{ background: glare }} />}

        {plan.popular && (
          <motion.span
            style={{ transform: 'translateZ(50px)', background: GRADIENT }}
            animate={reduce ? undefined : { y: [0, -3, 0] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute top-0 right-4 z-10 inline-flex items-center gap-1 rounded-b-lg px-2.5 py-1 text-xs font-semibold text-white shadow-lg"
          >
            <Sparkles className="size-3" aria-hidden /> Đề xuất
          </motion.span>
        )}
        <div className="relative" style={{ transform: 'translateZ(30px)' }}>
          <h3 className={cn('text-lg font-semibold text-brand-900', plan.popular && 'pr-24')}>{plan.name}</h3>
          {plan.tagline && <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{plan.tagline}</p>}
          <p className="mt-5 flex flex-wrap items-baseline gap-x-1" style={{ transform: 'translateZ(24px)' }}>
            {free ? (
              <span className="text-4xl font-bold tracking-tight text-brand-900">Miễn phí</span>
            ) : (
              <>
                <span className="text-4xl font-bold tracking-tight text-brand-900"><Roll text={vnd.format(priceOf(plan, billing))} dir={dir} /></span>
                <span className="text-lg font-semibold text-muted-foreground">đ</span>
                <span className="ml-1 text-sm text-muted-foreground">/ tháng</span>
              </>
            )}
          </p>
          <p className="mt-1.5 min-h-4 text-xs text-muted-foreground">{note}</p>
        </div>
        <ul className="relative mt-5 flex-1 space-y-2.5 text-sm text-slate-700" style={{ transform: 'translateZ(14px)' }}>
          {plan.features.map((f, i) => (
            <motion.li
              key={f}
              className="flex items-start gap-2.5"
              initial={{ opacity: 0, x: reduce ? 0 : -8 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.15 + i * 0.06 }}
            >
              <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full text-white" style={{ background: GRADIENT }}>
                <Check className="size-2.5" strokeWidth={3.5} aria-hidden />
              </span>
              {f}
            </motion.li>
          ))}
        </ul>
        {link ? (
          <motion.a ref={linkRef} href={mailto(email, plan, billing)} aria-label={`Nhận tư vấn gói ${plan.name} qua email`} className={ctaClass} {...ctaMotion}>
            {ctaContent}
          </motion.a>
        ) : (
          <motion.button type="button" onClick={() => { picked.current = true; onPick(); }} aria-pressed={selected} aria-label={`Chọn gói ${plan.name}`} className={ctaClass} {...ctaMotion}>
            {ctaContent}
          </motion.button>
        )}
      </motion.div>
      {selected && !reduce && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 rounded-2xl blur-xl"
          style={{ background: GRADIENT }}
          initial={{ opacity: 0 }}
          animate={{ opacity: [0.35, 0.6, 0.35] }}
          transition={{ duration: 2.4, repeat: Infinity }}
        />
      )}
    </motion.li>
  );
}

/** Số cột theo số gói; giá VND dài nên dưới màn lớn xếp một cột cho dễ đọc. */
function columns(count: number) {
  if (count <= 1) return 'mx-auto max-w-md';
  if (count === 2) return 'mx-auto max-w-3xl sm:grid-cols-2';
  if (count === 3) return 'mx-auto max-w-md lg:max-w-none lg:grid-cols-3';
  return 'mx-auto max-w-md sm:max-w-none sm:grid-cols-2 xl:grid-cols-4';
}

export function PricingPlanTilt({ plans, email, defaultPlanId, className }: PricingPlanTiltProps) {
  const reduce = useReducedMotion();
  const uid = React.useId();
  const [billing, setBilling] = React.useState<Billing>('monthly');
  const [dir, setDir] = React.useState<1 | -1>(1);
  const [sel, setSel] = React.useState<string | null>(defaultPlanId ?? null);
  const choose = (b: Billing) => {
    if (b === billing) return;
    setDir(b === 'yearly' ? -1 : 1);
    setBilling(b);
  };
  const opts: { id: Billing; label: string }[] = [{ id: 'monthly', label: 'Theo tháng' }, { id: 'yearly', label: 'Theo năm' }];
  const key = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    // Nút chưa chọn sẽ thành nút được chọn: chuyển focus theo như radio thật.
    e.currentTarget.querySelector<HTMLButtonElement>('[role="radio"][aria-checked="false"]')?.focus();
    choose(billing === 'monthly' ? 'yearly' : 'monthly');
  };

  // Chỉ hiện chọn tháng/năm khi có gói bán theo năm.
  const hasYearly = plans.some((p) => p.yearly !== null && p.monthly > 0);
  const savings = plans.filter((p) => p.yearly !== null && p.monthly > 0).map(savingOf);
  const best = Math.max(0, ...savings);
  const saveLabel = savings.every((s) => s === best) ? `Tiết kiệm ${best}%` : `Tiết kiệm đến ${best}%`;

  return (
    <div className={cn('relative w-full', className)}>
      {hasYearly && (
        <div className="relative flex flex-wrap items-center justify-center gap-3">
          <div role="radiogroup" aria-labelledby={`${uid}-b`} onKeyDown={key} className="relative inline-grid grid-cols-2 rounded-full border border-border bg-card p-1">
            <span id={`${uid}-b`} className="sr-only">Kỳ thanh toán</span>
            {opts.map((o) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={billing === o.id}
                tabIndex={billing === o.id ? 0 : -1}
                onClick={() => choose(o.id)}
                className={cn(
                  'relative min-h-11 min-w-28 rounded-full px-4 text-sm font-medium outline-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  billing === o.id ? 'text-white' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {billing === o.id && (
                  <motion.span layoutId="bill-pill" className="absolute inset-0 rounded-full" style={{ background: GRADIENT }}
                    transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 380, damping: 20 }} />
                )}
                <span className="relative">{o.label}</span>
              </button>
            ))}
          </div>
          {best > 0 && (
            <motion.span
              key={billing}
              animate={reduce ? undefined : billing === 'yearly' ? { scale: [1, 1.3, 1], rotate: [0, -8, 0] } : { scale: 1 }}
              transition={{ duration: 0.5 }}
              className="rounded-full px-2.5 py-1 text-xs font-semibold text-[#3a1a00]"
              style={{ background: `linear-gradient(120deg,${TANGERINE},#ffc15e)` }}
            >
              {saveLabel}
            </motion.span>
          )}
        </div>
      )}
      <ul className={cn('relative grid items-stretch gap-5 lg:gap-6', hasYearly && 'mt-8', columns(plans.length))}>
        {plans.map((p) => (
          <PlanCard key={p.id} plan={p} billing={billing} dir={dir} email={email} selected={sel === p.id} dim={!!sel && sel !== p.id} onPick={() => setSel(p.id)} />
        ))}
      </ul>
    </div>
  );
}
