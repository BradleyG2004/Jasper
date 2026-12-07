import { QueryClientProvider } from '@tanstack/react-query';
import { CalendarPage } from '@/components/calendar/CalendarPage';
import { Toaster } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { JasperProvider } from '@/features/jasper/jasperStore';
import { queryClient } from '@/lib/queryClient';

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <JasperProvider>
          <CalendarPage />
        </JasperProvider>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
