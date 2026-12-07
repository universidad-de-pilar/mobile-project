import { Transform } from "class-transformer";
import { ArrayMaxSize, IsArray, IsString, IsUUID, Length } from "class-validator";
import { MAX_MENU_ITEMS } from "src/menus/domain/menu";

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class MenuNameDto {
    @Transform(trim)
    @IsString()
    @Length(1, 80)
    name: string;
}

// Mas de 200 lo rechaza el DTO con 400 (D-1); el caso de uso no repite el tope.
export class ReplaceMenuItemsDto {
    @IsArray()
    @ArrayMaxSize(MAX_MENU_ITEMS)
    @IsUUID('all', { each: true })
    product_ids: string[];
}

export class ReplaceMenuStoresDto {
    @IsArray()
    @IsUUID('all', { each: true })
    store_ids: string[];
}
