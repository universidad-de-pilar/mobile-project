import { Module } from "@nestjs/common";
import { TypeormUnitOfWork } from "./typeorm-unit-of-work";
import { UNIT_OF_WORK } from "./unit-of-work";

@Module({
  providers: [{ provide: UNIT_OF_WORK, useClass: TypeormUnitOfWork }],
  exports: [UNIT_OF_WORK],
})
export class DbModule {}
