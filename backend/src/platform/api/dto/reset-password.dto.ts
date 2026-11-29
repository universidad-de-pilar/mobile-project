import { IsString, Matches, MinLength } from "class-validator";
import { PASSWORD_MESSAGE, PASSWORD_MIN_LENGTH, PASSWORD_PATTERN } from "src/auth/api/dto/password-rule";

export class ResetPasswordDto {
    @IsString()
    @MinLength(PASSWORD_MIN_LENGTH)
    @Matches(PASSWORD_PATTERN, { message: PASSWORD_MESSAGE })
    password: string;
}
