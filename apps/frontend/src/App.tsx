import { QueryClientProvider } from '@tanstack/react-query';
import { CalendarPage } from '@/components/calendar/CalendarPage';
import { TooltipProvider } from '@/components/ui/tooltip';
import { queryClient } from '@/lib/queryClient';

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <CalendarPage />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
