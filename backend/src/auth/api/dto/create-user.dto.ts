import { IsEmail, IsString, Matches, MinLength } from "class-validator";
import { PASSWORD_MESSAGE, PASSWORD_MIN_LENGTH, PASSWORD_PATTERN } from "./password-rule";

export class RegisterUserDto {
    @IsEmail()
    email:string;

    @IsString()
    @MinLength(PASSWORD_MIN_LENGTH)
    @Matches(PASSWORD_PATTERN, { message: PASSWORD_MESSAGE })
    password:string;

    @IsString()
    @MinLength(3)
    first_name:string;

    @IsString()
    @MinLength(3)
    last_name:string;
}
