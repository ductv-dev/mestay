import { Download, Share } from 'lucide-react';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
}

const InstallContext = createContext<(() => void) | null>(null);

// Giữ sự kiện cài đặt khi chuyển từ trang đăng nhập sang menu trong ứng dụng.
export function InstallAppProvider({ children }: { children: ReactNode }) {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const onInstalled = () => setPrompt(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.warn('Không thể đăng ký service worker của MeStay', error);
    });
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  async function install() {
    if (!prompt) return;
    setPrompt(null);
    try {
      await prompt.prompt();
    } catch {
      toast.error('Không mở được cửa sổ cài đặt. Hãy thử lại từ menu trình duyệt.');
    }
  }

  return <InstallContext.Provider value={prompt ? install : null}>{children}</InstallContext.Provider>;
}

export function InstallAppButton({ className }: { className?: string }) {
  const install = useContext(InstallContext);
  const standalone = window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone;
  if (!import.meta.env.PROD || !window.isSecureContext || standalone) return null;

  const button = (
    <Button type="button" variant="ghost" className={className} onClick={install ?? undefined}>
      <Download /> Cài MeStay
    </Button>
  );
  if (install) return button;

  // iPad có thể dùng chuỗi nhận diện của máy Mac khi xem trang cho máy tính.
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!ios) return null;

  return (
    <Dialog>
      <DialogTrigger asChild>{button}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cài MeStay</DialogTitle>
          <DialogDescription>Mở trang này trong Safari và làm theo các bước sau.</DialogDescription>
        </DialogHeader>
        <ol className="list-decimal space-y-3 pl-5">
          <li>Chạm vào <Share className="inline size-4" /> <b>Chia sẻ</b> trong menu Safari.</li>
          <li>Chọn <b>Thêm vào Màn hình chính</b>.</li>
          <li>Bật <b>Mở dưới dạng ứng dụng web</b> nếu có, rồi chạm <b>Thêm</b>.</li>
        </ol>
      </DialogContent>
    </Dialog>
  );
}
