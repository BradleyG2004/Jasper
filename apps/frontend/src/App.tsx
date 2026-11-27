import { AppLayout } from '@/components/layout/AppLayout';
import { Card } from '@/components/ui/card';
import { TooltipProvider } from '@/components/ui/tooltip';

export function App() {
  return (
    <TooltipProvider>
      <AppLayout title="Occupation des environnements">
        <Card className="text-label-2">Calendrier à venir.</Card>
      </AppLayout>
    </TooltipProvider>
  );
}
