import { CalendarDays } from 'lucide-react';
import { useId, useRef, type ComponentProps } from 'react';
import { IconButton } from '../common/IconButton.tsx';
import { Popover } from '../common/Popover.tsx';
import { Calendar } from './Calendar.tsx';

interface CalendarMenuProps extends ComponentProps<typeof Calendar> {
  className?: string;
}

/** The calendar behind a button, for screens without room to show it all the time. */
export function CalendarMenu({ className, onSelect, ...calendar }: CalendarMenuProps) {
  const popoverId = useId();
  const popover = useRef<HTMLDivElement>(null);

  return (
    <>
      <IconButton
        icon={CalendarDays}
        label="Go to a day"
        className={className}
        popoverTarget={popoverId}
      />
      <Popover ref={popover} id={popoverId} label="Go to a day">
        <Calendar
          {...calendar}
          onSelect={(day) => {
            popover.current?.hidePopover();
            onSelect(day);
          }}
        />
      </Popover>
    </>
  );
}
