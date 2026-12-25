import {
  DEFAULT_PROPERTY_FEATURES,
  PROPERTY_FEATURE_LABELS,
  PROPERTY_FEATURES,
  PROPERTY_TYPE_LABELS,
  PROPERTY_TYPES,
  type PropertyFeature,
  type PropertyType,
} from '@mestay/shared';
import { AppSelect } from '@/components/common/app-select';
import { FormField } from '@/components/common/form';
import { Checkbox } from '@/components/ui/checkbox';

export interface PropertyModel {
  businessType: PropertyType;
  features: PropertyFeature[];
}

/** Thuê giờ đứng cạnh thuê ngày vì dùng chung phòng. */
const DISPLAY_ORDER: readonly PropertyFeature[] = ['daily', 'hourly', 'monthly'];

/** "Thuê ngày, Thuê giờ, Thuê tháng" cho phần thông tin tòa. */
export const featureText = (features: readonly PropertyFeature[]) =>
  DISPLAY_ORDER.filter((feature) => features.includes(feature)).map((feature) => PROPERTY_FEATURE_LABELS[feature].label).join(', ');

/**
 * Chọn mô hình kinh doanh và hình thức cho thuê của tòa. Đổi mô hình thì chọn lại hình thức mặc định của mô hình đó;
 * luôn giữ ít nhất một hình thức.
 */
export function PropertyModelFields({ value, onChange, className }: {
  value: PropertyModel;
  onChange: (value: PropertyModel) => void;
  className?: string;
}) {
  function toggle(feature: PropertyFeature, on: boolean) {
    let next = on ? [...value.features, feature] : value.features.filter((f) => f !== feature);
    // Thuê giờ dùng chung phòng thuê ngày: bật thuê giờ thì bật thuê ngày, tắt thuê ngày thì tắt thuê giờ.
    if (on && feature === 'hourly') next.push('daily');
    if (!on && feature === 'daily') next = next.filter((f) => f !== 'hourly');
    onChange({ ...value, features: PROPERTY_FEATURES.filter((f) => next.includes(f)) });
  }

  return (
    <div className={className}>
      <FormField label="Mô hình kinh doanh" hint="Chọn mô hình sẽ bật sẵn các hình thức cho thuê phù hợp, sau đó vẫn chỉnh được.">
        <AppSelect className="w-full" value={value.businessType}
          onValueChange={(next) => {
            const businessType = next as PropertyType;
            onChange({ businessType, features: [...DEFAULT_PROPERTY_FEATURES[businessType]] });
          }}
          options={PROPERTY_TYPES.map((type) => ({ value: type, label: PROPERTY_TYPE_LABELS[type] }))} />
      </FormField>
      <fieldset className="mt-4 grid gap-1">
        <legend className="mb-1 text-sm font-medium">Hình thức cho thuê</legend>
        {DISPLAY_ORDER.map((feature) => {
          const checked = value.features.includes(feature);
          // Không cho bỏ hình thức cuối cùng: tòa phải nhận thuê ngày hoặc thuê tháng.
          const last = checked && feature !== 'hourly' && !value.features.includes(feature === 'daily' ? 'monthly' : 'daily');
          return (
            <label key={feature} className="flex min-h-11 items-start gap-3 rounded-lg py-1.5 text-sm has-disabled:cursor-not-allowed">
              <Checkbox className="mt-0.5" checked={checked} disabled={last}
                onCheckedChange={(on) => toggle(feature, on === true)} />
              <span>
                <span className="font-medium">{PROPERTY_FEATURE_LABELS[feature].label}</span>
                <span className="block text-xs text-muted-foreground">{PROPERTY_FEATURE_LABELS[feature].hint}</span>
              </span>
            </label>
          );
        })}
        <p className="text-xs text-muted-foreground">
          Tắt một hình thức chỉ được khi tòa không còn lượt thuê đó đang ở, sắp tới hoặc kỳ chưa thu. Mục không tòa nào dùng sẽ ẩn khỏi menu.
        </p>
      </fieldset>
    </div>
  );
}
