import { BadRequestException } from '@nestjs/common';
import { THEME_PLACES, ThemeImagePlace } from './theme';

export const invalidThemePlace = () =>
  new BadRequestException({
    statusCode: 400,
    message: 'place must be logo, banner or background',
    error: 'Bad Request',
    code: 'INVALID_THEME_PLACE',
  });

export const parseThemePlace = (place: string): ThemeImagePlace => {
  if (!(THEME_PLACES as readonly string[]).includes(place)) {
    throw invalidThemePlace();
  }
  return place as ThemeImagePlace;
};
