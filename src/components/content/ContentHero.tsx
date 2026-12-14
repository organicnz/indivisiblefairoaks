import Image from 'next/image';
import { ContentHeroFrame } from './ContentHeroFrame';

type ContentHeroProps = {
  src: string;
  priority: boolean;
};

export function ContentHero({ src, priority }: ContentHeroProps) {
  return (
    <ContentHeroFrame>
      <Image
        src={src}
        alt=""
        fill
        sizes="(max-width: 768px) 100vw, 896px"
        className="object-cover"
        priority={priority}
      />
    </ContentHeroFrame>
  );
}
