import type { ReactNode } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { ChampionIcon } from '@hugeicons/core-free-icons'

/** Dark banner with fixed colours, so it reads the same in light and dark mode. */
export const TournamentHero = ({
  eyebrow,
  title,
  text,
  children,
}: {
  eyebrow: string
  title: string
  text: string
  children?: ReactNode
}) => (
  <section className='relative overflow-hidden rounded-3xl bg-[#0b1410] px-5 py-7 text-[#ffffff] md:px-10 md:py-10'>
    <HugeiconsIcon
      icon={ChampionIcon}
      size={240}
      className='pointer-events-none absolute -right-10 -bottom-12 text-[#c6f135] opacity-10 md:right-6'
    />
    <div className='relative flex flex-col gap-6'>
      <div className='flex max-w-xl flex-col gap-3'>
        <span className='w-fit rounded-full bg-[#c6f135] px-3 py-1 text-xs font-semibold text-[#000000]'>
          {eyebrow}
        </span>
        <h1 className='text-2xl font-bold md:text-4xl'>{title}</h1>
        <p className='text-sm text-[#ffffff]/70 md:text-base'>{text}</p>
      </div>
      {children}
    </div>
  </section>
)

export const HeroStat = ({ label, value }: { label: string; value: string }) => (
  <div className='flex flex-col rounded-2xl bg-[#ffffff]/8 px-4 py-3'>
    <span className='text-[11px] font-medium text-[#ffffff]/60'>{label}</span>
    <span className='text-base font-bold tabular-nums md:text-lg'>{value}</span>
  </div>
)
