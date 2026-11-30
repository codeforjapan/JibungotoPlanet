import { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/router'
import { Box, Heading, Text } from '@chakra-ui/react'
import { Controller, FieldErrors, useForm } from 'react-hook-form'
import DatasourceFooter from 'components/DatasourceFooter'
import { useProfile } from 'hooks/profile'
import { Answer, bypassedKeys, withoutKeys } from 'utils/answers'
import { toBoolean } from 'utils/datatype'
import QuestionHeader from './QuestionHeader'
import api from '../../../utils/api'
import BasicButton from '../../atoms/buttons/Basic'
import RadioGroups from '../../atoms/inputs/RadioGroup'
import SelectBox from '../../atoms/inputs/Select'
import TextField from '../../atoms/inputs/TextField'

type Props = {
  questionPage: Questions.Page
}

// プロフィールの読み込みが終わっていない、または読み込めなかったとき
const PROFILE_ERROR_MESSAGE =
  '回答を保存できませんでした。時間をおいて、ページを読み込み直してください。'
const SEND_ERROR_MESSAGE =
  '回答を保存できませんでした。入力内容を確かめて、もう一度お試しください。'

const QuestionForm: FC<Props> = ({ questionPage }) => {
  const { profile, setProfile, userInfoDone } = useProfile()
  const [isTransitioning, setIsTransitioning] = useState(false)
  const [sendError, setSendError] = useState('')
  const [isSkipping, setIsSkipping] = useState(false)
  // 二度押しで2回保存しないように、描画を待たずに判定する
  const skippingRef = useRef(false)

  const router = useRouter()
  const defautValues: { [key: string]: string | number | undefined } = {}
  for (const question of questionPage.questions) {
    defautValues[question.key] = ''
  }

  const questionKeys = useMemo(() => {
    return questionPage.questions.map((q) => q.key)
  }, [questionPage])

  const {
    control,
    handleSubmit,
    formState: { isSubmitting }
  } = useForm({ defaultValues: defautValues })

  const submit = async (formData: any) => {
    // フォームには前に表示したページの値も残っている（ヘッダーの「戻る」で離れたページの値は空のまま残る）ので、今のページの項目だけを使う
    let data: Answer = {}
    for (const key of questionKeys) {
      data[key] = formData[key]
    }
    if (questionPage.beforeSubmitProcess) {
      data = questionPage.beforeSubmitProcess(data)
    }

    setSendError('')
    try {
      await sendData(data)
    } catch (error) {
      console.log(error)
      setSendError(profile ? SEND_ERROR_MESSAGE : PROFILE_ERROR_MESSAGE)
      return
    }

    try {
      let nextPageUid = nextQuestionUid(data)

      setIsTransitioning(true)
      if (questionPage.isLast || nextPageUid === 'result') {
        if (!userInfoDone) {
          router.push(`/userinfo?category=${questionPage.category}`)
          return
        }
        router.push(`/category/${questionPage.category}/result`)
      } else {
        router.push(
          `/category/${questionPage.category}/questions/${nextPageUid}`
        )
      }
    } catch (error) {
      console.log(error)
    }
  }

  useEffect(() => {
    setIsTransitioning(false)
    setSendError('')
  }, [router.asPath])

  const sendDataParamsKey = useMemo(() => {
    switch (questionPage.category) {
      case 'mobility':
        return 'mobilityAnswer'
      case 'housing':
        return 'housingAnswer'
      case 'food':
        return 'foodAnswer'
      case 'other':
        return 'otherAnswer'
      default:
        return ''
    }
  }, [questionPage.category])

  const nextQuestionUid = useCallback(
    (data: { [key: string]: string | number }) => {
      let questionValue = toBoolean(data[questionKeys[0]])
      const answeredNextPageUid = questionPage.questions[0].options?.find(
        (qo) => qo.value === questionValue
      )
      const uid =
        answeredNextPageUid?.nextPageUid || questionPage.defaultNextPageUid
      return uid
    },
    [questionKeys, questionPage]
  )

  // 編集中のカテゴリの回答だけを送る
  // （ほかのカテゴリや属性も送ると、別のタブなどで保存した新しい回答を古い値で上書きしてしまう）
  const putAnswer = useCallback(
    async (answer: Answer, estimate: boolean) => {
      // 読み込む前に送ると回答が保存されないまま次へ進んでしまうので、失敗として扱う
      if (!profile) throw new Error('profile is not loaded')
      const { data } = await api.put(`/profiles/${profile.id}`, {
        [sendDataParamsKey]: answer,
        estimate
      })
      setProfile(data)
    },
    [profile, sendDataParamsKey, setProfile]
  )

  const savedAnswer: Answer = useMemo(
    () =>
      (profile && profile[sendDataParamsKey as keyof Profile.Profile]) || {},
    [profile, sendDataParamsKey]
  )

  const sendData = useCallback(
    async (data: Answer) => {
      let nextPageUid = nextQuestionUid(data)
      // 保存済みの回答に今のページの項目を重ね、分岐で通らなくなったページの項目を消す
      await putAnswer(
        withoutKeys(
          { ...savedAnswer, ...data },
          bypassedKeys(questionPage, nextPageUid, false)
        ),
        questionPage.isLast || nextPageUid === 'result' ? true : false
      )
    },
    [savedAnswer, questionPage, nextQuestionUid, putAnswer]
  )

  const skipQuestion = async () => {
    const nextPageUid = questionPage.skipToPageUid
    if (
      !nextPageUid ||
      isSubmitting ||
      skippingRef.current ||
      isTransitioning
    ) {
      return
    }
    skippingRef.current = true
    setSendError('')
    setIsSkipping(true)
    try {
      // 前に答えた値が計算に使われないように、スキップした項目を消して保存する
      await putAnswer(
        withoutKeys(savedAnswer, bypassedKeys(questionPage, nextPageUid, true)),
        false
      )
    } catch (error) {
      console.log(error)
      setSendError(profile ? SEND_ERROR_MESSAGE : PROFILE_ERROR_MESSAGE)
      return
    } finally {
      skippingRef.current = false
      setIsSkipping(false)
    }
    setIsTransitioning(true)
    // スキップ先は質問ページだけ（skipToPageUid に result を指定するページはない）
    router.push(`/category/${questionPage.category}/questions/${nextPageUid}`)
  }

  const QuestionInput: FC<{
    question: Questions.Question
    onChange: () => void
    value: string | number | undefined
    errors: FieldErrors<{
      [key: string]: string | number | undefined
    }>
  }> = ({ question, onChange, value, errors }) => {
    switch (question.answerType) {
      case 'select':
        const selectOptions =
          question.options?.map((option) => {
            const val =
              typeof option.value === 'number'
                ? option.value
                : String(option.value)
            return { value: val, label: option.label }
          }) || []
        return (
          <>
            <SelectBox
              onChange={onChange}
              value={value ?? ''}
              options={selectOptions}
              disabled={isSubmitting}
              returnValueType={question.returnValueType}
            />
            <Text mt={1} fontSize="11px" color="red.300">
              {errors[question.key]?.message}
            </Text>
          </>
        )
      case 'radio':
        const radioOptions =
          question.options?.map((option) => {
            const val =
              typeof option.value === 'number'
                ? option.value
                : String(option.value)
            return {
              value: val,
              label: option.label,
              subLabel: option.subLabel
            }
          }) || []
        return (
          <>
            <RadioGroups
              onChange={onChange}
              options={radioOptions}
              value={value}
              disabled={isSubmitting}
            />
            <Text mt={1} fontSize="11px" color="red.300">
              {errors[question.key]?.message}
            </Text>
          </>
        )
      default:
        return (
          <Box mb={7}>
            <>
              <TextField
                onChange={onChange}
                value={value}
                type={question.answerType}
                unitText={question.unitText}
                disabled={isSubmitting}
              />
              <Text mt={1} fontSize="11px" color="red.300">
                {errors[question.key]?.message}
              </Text>
            </>
          </Box>
        )
    }
  }

  const validateFormInput = (question: Questions.Question, v: any) => {
    if (v === '' || v === undefined || v === null) {
      return 'すべての項目が入力必須です。'
    }
    if (typeof v === 'number' && v < 0) {
      return '0以上で入力してください。'
    }
    if (
      typeof v === 'number' &&
      question.max !== undefined &&
      v > question.max
    ) {
      return `${question.max.toLocaleString()}${question.unitText ?? ''}以下で入力してください。`
    }
    return true
  }

  return (
    <Box pb="100px">
      <QuestionHeader questionPage={questionPage} />
      <Box fontSize="24px" textAlign="center" mb={5}>
        <Heading as="h1" fontSize={{ base: '24px' }}>
          {questionPage.title}
        </Heading>
        {questionPage.supplement && (
          <Text fontSize="14px" mt={2} textAlign="center" fontWeight="normal">
            {questionPage.supplement}
          </Text>
        )}
      </Box>
      <form onSubmit={handleSubmit(submit, () => setSendError(''))}>
        <Box pb="30px">
          {questionPage.questions.map((question) => (
            <Box key={question.key} mb={5}>
              {question.description && (
                <Heading as="h2" fontSize="18px" mb={2}>
                  {question.description}
                </Heading>
              )}
              {question.subDescription && (
                <Text fontSize="14px" mb={2}>
                  {question.subDescription}
                </Text>
              )}
              <Controller
                control={control}
                name={question.key}
                rules={{
                  validate: (v) => validateFormInput(question, v)
                }}
                render={({
                  field: { value, onChange },
                  formState: { errors }
                }) => (
                  <QuestionInput
                    question={question}
                    onChange={onChange}
                    errors={errors}
                    value={value}
                  />
                )}
              />
            </Box>
          ))}
        </Box>

        <Box
          width="90%"
          maxWidth="100%"
          textAlign="center"
          position="absolute"
          bottom={5}
          left="50%"
          transform="translateX(-50%)"
        >
          {questionPage.skipToPageUid && (
            <Text
              fontSize={{ base: '18px' }}
              fontWeight="bold"
              textAlign="center"
              textDecoration="underline"
              mb="30px"
              cursor="pointer"
              onClick={() => skipQuestion()}
            >
              分からないのでスキップする
            </Text>
          )}
          {sendError && (
            <Text mb={3} fontSize="14px" color="red.300">
              {sendError}
            </Text>
          )}
          <BasicButton
            type="submit"
            theme="brandPrimary"
            isNext
            width="90%"
            margin="0 auto 20px"
            isLoading={isSubmitting || isSkipping || isTransitioning}
          >
            次へ進む
          </BasicButton>

          <DatasourceFooter />
        </Box>
      </form>
    </Box>
  )
}

export default QuestionForm
