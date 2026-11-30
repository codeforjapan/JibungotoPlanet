import { FC, useMemo } from 'react'
import { Select } from '@chakra-ui/react'

type Props = {
  options: { value: string | number; label: string }[]
  onChange: (v: string | number) => void
  value?: string | number
  defaultValue?: string
  description?: string
  disabled?: boolean
  returnValueType?: Questions.ReturnValueType
}

const SelectBox: FC<Props> = ({
  options,
  onChange,
  value,
  defaultValue,
  disabled = false,
  returnValueType
}) => {
  const selectOptions = useMemo(() => {
    return [{ value: '', label: '選択してください。' }, ...options]
  }, [options])

  const handleChange = (v: string) => {
    // 「選択してください。」は未回答のまま（数値にすると 0 になり、保存できない値を送ってしまう）
    if (returnValueType === 'number' && v !== '') {
      onChange(Number(v))
    } else {
      onChange(v)
    }
  }

  return (
    <Select
      borderColor="#cccccc"
      bg="white"
      size="lg"
      fontSize="16px"
      w="full"
      cursor="pointer"
      onChange={(e) => handleChange(e.target.value)}
      value={value}
      defaultValue={defaultValue}
      disabled={disabled}
    >
      {selectOptions.map((option, index) => (
        <option value={option.value} key={index}>
          {option.label}
        </option>
      ))}
    </Select>
  )
}

export default SelectBox
