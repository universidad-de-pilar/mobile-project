import { IsInt, Matches, Max, Min } from "class-validator";
import { END_TIME_RE, TIME_RE } from "src/shared/domain/schedule";

// Forma de la franja compartida por producto y categoria; la semantica (end > start, solape) la valida el caso de uso.
export class AvailabilitySlotDto {
    @IsInt()
    @Min(1)
    @Max(127)
    days: number;

    @Matches(TIME_RE)
    start: string;

    // 24:00 cubre hasta el ultimo minuto del dia (solo en franjas de disponibilidad).
    @Matches(END_TIME_RE)
    end: string;
}
