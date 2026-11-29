-- Курстун карточкасы: «эмнелерди үйрөнөсүз» тизмеси жана эски баа (сызылган).
alter table public.courses add column if not exists highlights_ky text[] not null default '{}';
alter table public.courses add column if not exists highlights_ru text[] not null default '{}';
alter table public.tariffs add column if not exists old_price_som int check (old_price_som is null or old_price_som >= 0);

update public.courses set
  title_ky = 'Claude Code негиздери + монтаж',
  title_ru = 'Основы Claude Code + монтаж',
  description_ky = 'Программист болбосоң да болот. Claude Code менен иштегенди нөлдөн үйрөнөсүң, анан ошол эле Claude Code аркылуу видеоңду монтаждайсың.',
  description_ru = 'Можно без опыта в программировании. Научишься работать в Claude Code с нуля, а потом монтировать свои видео через тот же Claude Code.',
  highlights_ky = array[
    'Claude Code деген эмне жана аны кантип орнотуу (Windows, Mac)',
    'Claude''га Кыргызстандан кантип төлөө',
    'Тапшырманы туура берүү: план, CLAUDE.md, жыйынтыкты текшерүү',
    'Биринчи долбоор: сайт жасап, интернетке чыгаруу',
    'Видеону Claude Code менен монтаждоо: кесүү, субтитр, музыка',
    'Reels Template менен өз стилиңде рилс жасоо'
  ],
  highlights_ru = array[
    'Что такое Claude Code и как его установить (Windows, Mac)',
    'Как оплатить Claude из Кыргызстана',
    'Как ставить задачи: план, CLAUDE.md, проверка результата',
    'Первый проект: сделать сайт и выложить в интернет',
    'Монтаж видео через Claude Code: нарезка, субтитры, музыка',
    'Рилсы в своём стиле с Reels Template'
  ],
  published = true
where id = 'claude-code';

update public.tariffs set old_price_som = 3000, price_som = 1990 where course_id = 'claude-code' and level = 1;
