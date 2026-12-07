import { notFound } from 'next/navigation'

/**
 * A Community Edition account page (Community Edition plan §19): the community build replaces this file with the real
 * page under community/app/. Cloud's accounts are Ciphera ID's, so in Cloud this address does not exist.
 */
export default function CommunityEditionOnly(): never {
  notFound()
}
