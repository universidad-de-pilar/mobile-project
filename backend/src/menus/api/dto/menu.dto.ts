import { Transform, Type } from "class-transformer";
import { IsArray, IsOptional, IsString, IsUUID, Length, ValidateNested } from "class-validator";

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class MenuNameDto {
    @Transform(trim)
    @IsString()
    @Length(1, 80)
    name: string;
}

// Categoria del menu con sus productos; el orden del arreglo categories es el sort_order del menu.
export class MenuCategoryGroupDto {
    @IsUUID()
    category_id: string;

    // Opcional: omitido, null o vacio (tras trim) = usar el nombre del tenant.
    @IsOptional()
    @Transform(trim)
    @IsString()
    @Length(0, 80)
    display_name?: string | null;

    @IsArray()
    @IsUUID('all', { each: true })
    product_ids: string[];
}

// Forma nueva sin compatibilidad con { product_ids }; el tope total de 200 lo valida el caso de uso.
export class ReplaceMenuItemsDto {
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => MenuCategoryGroupDto)
    categories: MenuCategoryGroupDto[];
}

export class ReplaceMenuStoresDto {
    @IsArray()
    @IsUUID('all', { each: true })
    store_ids: string[];
}
