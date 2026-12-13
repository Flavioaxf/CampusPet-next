import { Card } from '@/components/ui/feedback';
import { PRODUCT_NAME, PRODUCT_VERSION, ProductLogo } from '@/lib/product';

/**
 * Sobre o aplicativo (06 §6): identidade do produto, sem dados da instituição nem pessoais, nas cores
 * do CampusPet (B-46).
 */
export function AboutAppPage() {
  return (
    <div className="product-brand space-y-6">
      <h1 className="text-2xl font-semibold">Sobre o aplicativo</h1>
      <Card className="flex flex-col items-center gap-3 py-8 text-center">
        <ProductLogo className="aspect-[1055/927] h-24 text-brand-800" />
        <p className="text-2xl font-semibold text-brand-800">{PRODUCT_NAME}</p>
        <p className="text-sm text-slate-600">Versão {PRODUCT_VERSION}</p>
        <p className="max-w-prose text-slate-800">
          Aplicativo para ONGs, abrigos e projetos de proteção animal organizarem o cuidado dos animais, as adoções e as
          contas.
        </p>
      </Card>
      <Card className="space-y-4">
        <section className="space-y-1">
          <h2 className="text-lg font-semibold">Origem</h2>
          <p className="text-slate-800">
            Nasceu no projeto de extensão de proteção animal da Universidade do Estado do Rio Grande do Norte (UERN).
          </p>
        </section>
        <section className="space-y-1">
          <h2 className="text-lg font-semibold">Licença</h2>
          <p className="text-slate-800">Distribuição sob licença MIT pretendida, ainda não efetivada.</p>
        </section>
      </Card>
    </div>
  );
}
