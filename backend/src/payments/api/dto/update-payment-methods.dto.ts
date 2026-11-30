import { IsBoolean } from "class-validator";

export class UpdatePaymentMethodsDto {
    @IsBoolean()
    cash: boolean;
}
